import type { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { Category } from "@core/FileStructue/Category/Category";
import type ParseError from "@ext/markdown/core/Parser/Error/ParseError";
import { setComments } from "@ext/markdown/elements/comment/edit/logic/stores/CommentsStore";
import AgentResourcesProvider from "../../core/agentResourcesProvider";
import { AgentArticleParser } from "../parser";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { updateCatalogItem, updateCatalogItemInUi, withCopiedFiles } from "../utils/catalogItem";
import { CatalogItemLookup } from "../utils/catalogPaths";
import { CatalogPropertiesDocument } from "../utils/catalogProperties";

type ReplaceCatalogItemInput = {
	catalogName: string;
	itemPath?: string;
	oldContent: string;
	newContent: string;
	replaceAll: boolean;
};

export async function runReplaceCatalogItem(context: ToolExecutionContext): Promise<ToolExecutionResult> {
	const input = context.input as ReplaceCatalogItemInput;
	const { catalogName, itemPath, oldContent, newContent, replaceAll } = input;
	const readOnlyError = AgentResourcesProvider.readOnlyError(catalogName);
	if (readOnlyError) return fail(readOnlyError);
	if (!oldContent) {
		return fail("oldContent must be non-empty.");
	}

	const { app, ctx, commands, openCatalogName, openItemPath, sessionId } = context;
	const catalog = await app.wm.current().getCatalog(catalogName, ctx);
	const normalized = CatalogItemLookup.normalizePath(itemPath ?? "");
	if (CatalogPropertiesDocument.is(normalized)) {
		if (!catalog) return fail("Catalog not found");
		return replaceInCatalogProperties(context, catalog, input);
	}

	const resolved = normalized ? await CatalogItemLookup.resolve(catalog, catalogName, normalized) : null;
	if (normalized && !resolved) return fail(AgentResourcesProvider.notFoundMessage(catalogName, normalized));
	const items = resolved
		? [resolved.item]
		: [catalog.getRootCategory(), ...(catalog.getItems() as Article[])].filter((item) => item.hasContent());

	const hits: { item: Article | Category; parser: AgentArticleParser; source: string; occurrences: number }[] = [];
	for (const item of items) {
		const parser = await AgentArticleParser.open(app, ctx, commands, catalog, item, sessionId);
		const source = await parser.getMarkdownForAgent();
		const occurrences = source.split(oldContent).length - 1;
		if (occurrences) hits.push({ item, parser, source, occurrences });
	}

	const totalOccurrences = hits.reduce((sum, hit) => sum + hit.occurrences, 0);
	if (!totalOccurrences) {
		return fail(normalized ? "oldContent not found in document." : "oldContent not found in catalog.");
	}
	if (!replaceAll && totalOccurrences > 1) {
		return fail(
			`oldContent has multiple occurrences (${totalOccurrences}). Set replaceAll=true or provide a more specific oldContent.`,
		);
	}

	try {
		const resultItems = [];
		let openPropsChanged = false;
		for (const hit of hits) {
			const content = hit.source.split(oldContent).join(newContent);
			const parsedContent = await updateCatalogItem(app, ctx, catalog, hit.item, hit.parser, content);
			const lookup = resolved?.lookup ?? CatalogItemLookup.fromCatalogItem(catalog, hit.item);
			if (openCatalogName === lookup.catalogName && openItemPath === lookup.itemPath) {
				await updateCatalogItemInUi(hit.item, parsedContent);
				openPropsChanged ||= hit.parser.propsChanged;
			}
			const { copiedFiles, deletedFiles } = hit.parser;
			resultItems.push({
				...lookup.asAgentJSON(),
				replacedCount: hit.occurrences,
				...(copiedFiles.length ? { copiedFiles } : {}),
				...(deletedFiles.length ? { deletedFiles } : {}),
			});
		}
		setComments(
			await catalog.customProviders.commentProvider.getCommentsByAuthors(
				app.parser,
				app.parserContextFactory,
				ctx,
			),
		);
		return ok(
			{ replaceAll, replacedCount: totalOccurrences, items: resultItems },
			{
				navChanged: true,
				refreshPage: openPropsChanged,
			},
		);
	} catch (e) {
		const copiedFiles = hits.flatMap((hit) => hit.parser.copiedFiles);
		const cause = (e as ParseError).cause;
		if (cause) return fail(withCopiedFiles(`Parse failed: ${cause.message}`, copiedFiles));
		const msg = e instanceof Error ? e.message : String(e);
		return fail(withCopiedFiles(msg, copiedFiles));
	}
}

async function replaceInCatalogProperties(
	{ app, ctx }: ToolExecutionContext,
	catalog: ContextualCatalog,
	{ catalogName, oldContent, newContent, replaceAll }: ReplaceCatalogItemInput,
): Promise<ToolExecutionResult> {
	const parts = CatalogPropertiesDocument.toAgentMarkdown(catalog.props).split(oldContent);
	const occurrences = parts.length - 1;
	if (!occurrences) return fail("oldContent not found in document.");
	if (!replaceAll && occurrences > 1) {
		return fail(
			`oldContent has multiple occurrences (${occurrences}). Set replaceAll=true or provide a more specific oldContent.`,
		);
	}
	try {
		const usages = await CatalogPropertiesDocument.write(app, ctx, catalog, parts.join(newContent));
		const item = { ...CatalogPropertiesDocument.lookup(catalogName).asAgentJSON(), replacedCount: occurrences };
		return ok({ replaceAll, replacedCount: occurrences, items: [item], ...usages }, { refreshPage: true });
	} catch (e) {
		return fail(e instanceof Error ? e.message : String(e));
	}
}
