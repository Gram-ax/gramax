import type { Article } from "@core/FileStructue/Article/Article";
import type { Category } from "@core/FileStructue/Category/Category";
import type ParseError from "@ext/markdown/core/Parser/Error/ParseError";
import { setComments } from "@ext/markdown/elements/comment/edit/logic/stores/CommentsStore";
import AgentResourcesProvider from "../../core/agentResourcesProvider";
import { AgentArticleParser } from "../parser";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { updateCatalogItem, updateCatalogItemInUi, withCopiedFiles } from "../utils/catalogItem";
import { CatalogItemLookup } from "../utils/catalogPaths";
import { CatalogPropertiesDocument } from "../utils/catalogProperties";

type WriteCatalogItemInput = {
	catalogName: string;
	itemPath: string;
	content: string;
	headingId?: string;
};

export async function runWriteCatalogItem({
	app,
	ctx,
	commands,
	input,
	openCatalogName,
	openItemPath,
	sessionId,
}: ToolExecutionContext): Promise<ToolExecutionResult> {
	const { catalogName, itemPath, content, headingId } = input as WriteCatalogItemInput;
	const readOnlyError = AgentResourcesProvider.readOnlyError(catalogName);
	if (readOnlyError) return fail(readOnlyError);
	let parser: AgentArticleParser | undefined;
	try {
		const catalog = await app.wm.current().getCatalog(catalogName, ctx);
		if (CatalogPropertiesDocument.is(itemPath)) {
			if (!catalog) return fail("Catalog not found");
			if (headingId) return fail(`${itemPath} has no headings: write it without headingId`);
			const usages = await CatalogPropertiesDocument.write(app, ctx, catalog, content);
			return ok(
				{ ...CatalogPropertiesDocument.lookup(catalogName).asAgentJSON(), ...usages },
				{ refreshPage: true },
			);
		}
		const resolved = await CatalogItemLookup.resolve(catalog, catalogName, itemPath);
		if (!resolved) return fail(AgentResourcesProvider.notFoundMessage(catalogName, itemPath));
		const { item, lookup } = resolved;
		parser = await AgentArticleParser.open(app, ctx, commands, catalog, item as Article | Category, sessionId);
		const parsedContent = await updateCatalogItem(app, ctx, catalog, item, parser, content, headingId);
		setComments(
			await catalog.customProviders.commentProvider.getCommentsByAuthors(
				app.parser,
				app.parserContextFactory,
				ctx,
			),
		);
		const isOpen = openCatalogName === lookup.catalogName && openItemPath === lookup.itemPath;
		if (isOpen) await updateCatalogItemInUi(item, parsedContent);
		return ok(
			{
				...lookup.asAgentJSON(),
				...(headingId ? { headingId } : {}),
				...(parser.copiedFiles.length ? { copiedFiles: parser.copiedFiles } : {}),
				...(parser.deletedFiles.length ? { deletedFiles: parser.deletedFiles } : {}),
			},
			{ navChanged: true, refreshPage: isOpen && parser.propsChanged },
		);
	} catch (e) {
		const copiedFiles = parser?.copiedFiles ?? [];
		const cause = (e as ParseError).cause;
		if (cause) {
			const msg = `Parse failed: ${cause.message}`;
			return fail(withCopiedFiles(msg, copiedFiles));
		}
		const msg = e instanceof Error ? e.message : String(e);
		return fail(withCopiedFiles(`Failed to write item: ${msg}`, copiedFiles));
	}
}
