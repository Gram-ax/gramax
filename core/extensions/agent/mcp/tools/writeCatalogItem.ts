import { hasPendingArticleWrite } from "@core/FileStructue/Article/pendingArticleWrite";
import type ParseError from "@ext/markdown/core/Parser/Error/ParseError";
import { setComments } from "@ext/markdown/elements/comment/edit/logic/stores/CommentsStore";
import AgentResourcesProvider from "../../core/agentResourcesProvider";
import { AgentArticleParser } from "../parser";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { CatalogFragments } from "../utils/catalogFragments";
import {
	openCopyTarget,
	recordCatalogItemWrite,
	updateCatalogItem,
	updateCatalogItemInUi,
	withCopiedFiles,
} from "../utils/catalogItem";
import { CatalogItemLookup } from "../utils/catalogPaths";
import { CatalogPropertiesDocument } from "../utils/catalogProperties";
import { expandCopyLinks, hasCopyLinks } from "./copyLinks";

type WriteCatalogItemInput = {
	catalogName: string;
	itemPath: string;
	content: string;
	headingId?: string;
};

export async function runWriteCatalogItem(context: ToolExecutionContext): Promise<ToolExecutionResult> {
	const { app, ctx, commands, input, openCatalogName, openItemPath, sessionId } = context;
	const { catalogName, itemPath, content, headingId } = input as WriteCatalogItemInput;
	const readOnlyError = AgentResourcesProvider.readOnlyError(catalogName);
	if (readOnlyError) return fail(readOnlyError);
	let parser: AgentArticleParser | undefined;
	let savedWithCopy = false;
	try {
		if (typeof content !== "string") return fail("content is required");
		const copyLinks = hasCopyLinks(content);
		const catalog = await app.wm.current().getCatalog(catalogName, ctx);
		if (CatalogPropertiesDocument.is(itemPath)) {
			if (!catalog) return fail("Catalog not found");
			if (headingId) return fail(`${itemPath} has no headings: write it without headingId`);
			if (copyLinks) return fail("The properties document does not support @copy links");
			const usages = await CatalogPropertiesDocument.write(app, ctx, catalog, content);
			return ok(
				{ ...CatalogPropertiesDocument.lookup(catalogName).asAgentJSON(), ...usages },
				{ refreshPage: true },
			);
		}
		const resolved = await CatalogItemLookup.resolve(catalog, catalogName, itemPath);
		if (!resolved) return fail(AgentResourcesProvider.notFoundMessage(catalogName, itemPath));
		const { item, lookup } = resolved;
		const target = copyLinks ? await openCopyTarget(context, catalog, item) : undefined;
		parser = target?.parser ?? (await AgentArticleParser.open(app, ctx, commands, catalog, item, sessionId));
		const sectionEdit =
			headingId && copyLinks ? await parser.applyHeadingSectionEditWithRange(headingId, content) : undefined;
		const authored = sectionEdit?.markdown ?? content;
		const markdown = await expandCopyLinks(
			context,
			authored,
			{
				catalogName: catalog.name,
				path: item.ref.path.value,
				markdown: target?.markdown,
				usesTemplate: !!item.props.template,
				headingSectionStart: sectionEdit?.range.start,
			},
			sectionEdit ? [sectionEdit.range] : undefined,
		);
		const copySnapshot = markdown === authored ? undefined : target?.snapshot;
		const { parsedContent, fragments } = await updateCatalogItem(
			app,
			ctx,
			catalog,
			item,
			parser,
			markdown,
			sectionEdit ? undefined : headingId,
			markdown === authored ? undefined : authored,
			copySnapshot,
		);
		savedWithCopy = !!copySnapshot;
		await recordCatalogItemWrite(context, catalog, item);
		const fragment = await CatalogFragments.identify(
			catalog,
			item,
			await CatalogFragments.workspaceTools(app, ctx),
		);
		const edited = fragment ? [fragment, ...fragments] : fragments;
		const changedFragments = await CatalogFragments.report(app, ctx, edited);
		setComments(
			await catalog.customProviders.commentProvider.getCommentsByAuthors(
				app.parser,
				app.parserContextFactory,
				ctx,
			),
		);
		const isOpen = openCatalogName === lookup.catalogName && openItemPath === lookup.itemPath;
		if (isOpen && (!copySnapshot || !hasPendingArticleWrite(catalog.name, copySnapshot.path))) {
			await updateCatalogItemInUi(item, parsedContent, !copySnapshot);
		}
		return ok(
			{
				...lookup.asAgentJSON(),
				...(headingId ? { headingId } : {}),
				...(parser.copiedFiles.length ? { copiedFiles: parser.copiedFiles } : {}),
				...(parser.deletedFiles.length ? { deletedFiles: parser.deletedFiles } : {}),
				...(changedFragments.length ? { changedFragments } : {}),
			},
			{
				navChanged: true,
				refreshPage:
					(isOpen && parser.propsChanged) ||
					(await CatalogFragments.shownIn(app, ctx, edited, openCatalogName, openItemPath)),
			},
		);
	} catch (e) {
		const copiedFiles = parser?.copiedFiles ?? [];
		const cause = (e as ParseError).cause;
		const reason = e instanceof Error ? e.message : String(e);
		const msg = cause ? `Parse failed: ${cause.message}` : `Failed to write item: ${reason}`;
		const status = savedWithCopy ? "The article was saved. Read it again before retrying. " : "";
		return fail(withCopiedFiles(status + msg, copiedFiles));
	}
}
