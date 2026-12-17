import type { Article } from "@core/FileStructue/Article/Article";
import { hasPendingArticleWrite } from "@core/FileStructue/Article/pendingArticleWrite";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { Category } from "@core/FileStructue/Category/Category";
import type ParseError from "@ext/markdown/core/Parser/Error/ParseError";
import { setComments } from "@ext/markdown/elements/comment/edit/logic/stores/CommentsStore";
import AgentResourcesProvider from "../../core/agentResourcesProvider";
import { AgentArticleParser } from "../parser";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { CatalogFragments, type FragmentRef } from "../utils/catalogFragments";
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
	const copyLinks = hasCopyLinks(newContent);
	if (CatalogPropertiesDocument.is(normalized)) {
		if (!catalog) return fail("Catalog not found");
		if (copyLinks) return fail("The properties document does not support @copy links");
		return replaceInCatalogProperties(context, catalog, input);
	}

	const resolved = normalized ? await CatalogItemLookup.resolve(catalog, catalogName, normalized) : null;
	if (normalized && !resolved) return fail(AgentResourcesProvider.notFoundMessage(catalogName, normalized));
	const items = resolved
		? [resolved.item]
		: [catalog.getRootCategory(), ...(catalog.getItems() as Article[])].filter((item) => item.hasContent());

	const hits: {
		item: Article | Category;
		parser: AgentArticleParser;
		parts: string[];
		occurrences: number;
		snapshot?: Awaited<ReturnType<typeof openCopyTarget>>["snapshot"];
	}[] = [];
	const savedCopyTargets: string[] = [];
	try {
		for (const item of items) {
			const parser = await AgentArticleParser.open(app, ctx, commands, catalog, item, sessionId);
			const source = await parser.getMarkdownForAgent();
			if (!source.includes(oldContent)) continue;
			const target = copyLinks ? await openCopyTarget(context, catalog, item) : undefined;
			const targetParser = target?.parser ?? parser;
			const targetSource = target?.markdown ?? source;
			const parts = targetSource.split(oldContent);
			const occurrences = parts.length - 1;
			if (occurrences) hits.push({ item, parser: targetParser, parts, occurrences, snapshot: target?.snapshot });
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

		const expanded = new Map<Article | Category, string>();
		if (copyLinks) {
			for (const { item, parts } of hits) {
				let offset = 0;
				const ranges = parts.slice(0, -1).map((part) => {
					const start = offset + part.length;
					offset = start + newContent.length;
					return { start, end: offset };
				});
				const content = await expandCopyLinks(
					context,
					parts.join(newContent),
					{
						catalogName: catalog.name,
						path: item.ref.path.value,
						markdown: parts.join(oldContent),
						usesTemplate: !!item.props.template,
					},
					ranges,
				);
				expanded.set(item, content);
			}
		}
		const resultItems = [];
		let openPropsChanged = false;
		const fragments = new Map<string, FragmentRef>();
		const workspaceTools = await CatalogFragments.workspaceTools(app, ctx);
		for (const hit of hits) {
			const authored = hit.parts.join(newContent);
			const content = expanded.get(hit.item) ?? authored;
			const copySnapshot = content === authored ? undefined : hit.snapshot;
			const update = await updateCatalogItem(
				app,
				ctx,
				catalog,
				hit.item,
				hit.parser,
				content,
				undefined,
				content === authored ? undefined : authored,
				copySnapshot,
			);
			if (copySnapshot) savedCopyTargets.push(copySnapshot.path);
			await recordCatalogItemWrite(context, catalog, hit.item);
			const { parsedContent } = update;
			const fragment = await CatalogFragments.identify(catalog, hit.item, workspaceTools);
			for (const ref of fragment ? [fragment, ...update.fragments] : update.fragments)
				fragments.set(ref.address.asPath().value, ref);
			const lookup = resolved?.lookup ?? CatalogItemLookup.fromCatalogItem(catalog, hit.item);
			if (
				openCatalogName === lookup.catalogName &&
				openItemPath === lookup.itemPath &&
				(!copySnapshot || !hasPendingArticleWrite(catalog.name, copySnapshot.path))
			) {
				await updateCatalogItemInUi(hit.item, parsedContent, !copySnapshot);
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
		const edited = Array.from(fragments.values());
		const changedFragments = await CatalogFragments.report(app, ctx, edited);
		return ok(
			{
				replaceAll,
				replacedCount: totalOccurrences,
				items: resultItems,
				...(changedFragments.length ? { changedFragments } : {}),
			},
			{
				navChanged: true,
				refreshPage:
					openPropsChanged ||
					(await CatalogFragments.shownIn(app, ctx, edited, openCatalogName, openItemPath)),
			},
		);
	} catch (e) {
		const copiedFiles = hits.flatMap((hit) => hit.parser.copiedFiles);
		const status = savedCopyTargets.length
			? `Changes were saved in ${savedCopyTargets.join(", ")}. Read those articles again before retrying. `
			: "";
		const cause = (e as ParseError).cause;
		const msg = cause ? `Parse failed: ${cause.message}` : e instanceof Error ? e.message : String(e);
		return fail(withCopiedFiles(status + msg, copiedFiles));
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
