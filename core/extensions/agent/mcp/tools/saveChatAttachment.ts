import Path from "@core/FileProvider/Path/Path";
import AgentResourcesProvider from "../../core/agentResourcesProvider";
import { FileConverter } from "../parser";
import { LinkAdapter } from "../parser/adapters/linkAdapter";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { Attachment } from "../utils/attachment";
import { saveAttachmentAsResource } from "../utils/attachmentResource";
import { CatalogItemLookup } from "../utils/catalogPaths";

type SaveChatAttachmentInput = {
	attachmentItemPath: string;
	catalogName: string;
	targetItemPath: string;
};

export async function runSaveChatAttachment({
	app,
	ctx,
	commands,
	input,
	sessionId,
}: ToolExecutionContext): Promise<ToolExecutionResult> {
	const { attachmentItemPath, catalogName, targetItemPath } = input as SaveChatAttachmentInput;
	const readOnlyError = AgentResourcesProvider.readOnlyError(catalogName);
	if (readOnlyError) return fail(readOnlyError);
	try {
		const fileHandles = app.agentManager.sessions.fileHandles(sessionId);
		if (!sessionId || !fileHandles) return fail("Session is required");
		const parsed = Attachment.parsePath(attachmentItemPath);
		const target = parsed.kind === "file" ? fileHandles.resolve(parsed.address) : null;
		if (target?.kind !== "attachment") return fail("attachmentItemPath must be @attachments/a<n>");

		const catalog = await app.wm.current().getCatalog(catalogName, ctx);
		if (!catalog) return fail("Catalog not found");
		const item =
			targetItemPath === ""
				? catalog.getRootCategory()
				: (await CatalogItemLookup.resolve(catalog, catalogName, targetItemPath))?.item;
		if (!item) return fail(AgentResourcesProvider.notFoundMessage(catalogName, targetItemPath));

		const lookup = CatalogItemLookup.fromCatalogItem(catalog, item);
		const articlePath = new Path(item.ref.path.value);
		const savedPath = await saveAttachmentAsResource(
			{ app, ctx, commands },
			sessionId,
			target.storagePath,
			catalogName,
			articlePath,
		);
		const savedName = new Path(savedPath).nameWithExtension;
		const resource = await LinkAdapter.toAgentResource(
			catalog,
			articlePath,
			articlePath.parentDirectoryPath.join(new Path(savedName)),
		);
		if (!resource) return fail("Item is outside its catalog");
		const href = fileHandles.issue(resource);
		const markdown = FileConverter.isImage(savedName) ? `![](${href})` : `[${savedName}](${href})`;

		return ok({ ...lookup.asAgentJSON(), href, markdown }, { navChanged: true });
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(`Failed to save attachment: ${msg}`);
	}
}
