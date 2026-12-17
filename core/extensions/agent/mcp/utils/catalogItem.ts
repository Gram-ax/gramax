import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { Article, Content } from "@core/FileStructue/Article/Article";
import { awaitPendingArticleWrite, hasPendingArticleWrite } from "@core/FileStructue/Article/pendingArticleWrite";
import { assertItemChangeable } from "@core/FileStructue/Catalog/CatalogBehavior";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { Category } from "@core/FileStructue/Category/Category";
import { getEditorStore } from "@core-ui/stores/EditorStore";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import getArticleWithTitle from "@ext/markdown/elements/article/edit/logic/getArticleWithTitle";
import { replaceWithOutsideContent } from "@ext/markdown/elements/video/edit/logic/videoUploads";
import assert from "assert";
import { AgentArticleParser } from "../parser";
import type { ArticleAdapterContext, CopiedFile } from "../parser/adapters/adapter";
import type { FragmentEdit } from "../parser/agentFragments";
import type { ToolExecutionContext } from "../tool";
import { CatalogFragments, type FragmentRef } from "./catalogFragments";
import { DocumentRevisionStore, documentRevision } from "./documentRevision";

export type CatalogItemUpdate = { parsedContent: Content; fragments: FragmentRef[] };
type CopyTarget = Pick<ToolExecutionContext, "commands" | "signal"> & {
	file: string | null;
	path: string;
};
const targetConflict = (path: string) =>
	`Target changed since it was last read (${path}). Read the target again before retrying`;

export async function openCopyTarget(
	{ app, ctx, commands, sessionId, signal }: ToolExecutionContext,
	catalog: ContextualCatalog,
	item: Article | Category,
) {
	const path = item.ref.path.value;
	await awaitPendingArticleWrite(catalog.name, path);
	signal?.throwIfAborted();
	const file = await item.readFile();
	const parser = await AgentArticleParser.open(app, ctx, commands, catalog, item, sessionId);
	const markdown = await parser.getMarkdownForAgent();
	const revisions = app.agentManager.sessions.documentRevisions?.(sessionId);
	const expectedRevision = revisions?.lastTarget(DocumentRevisionStore.catalogItemKey(catalog.name, path));
	if (expectedRevision !== undefined) {
		assert((await documentRevision(markdown, parser.fileHandles)) === expectedRevision, targetConflict(path));
	}
	return { parser, markdown, snapshot: { commands, signal, file, path } };
}

export async function recordCatalogItemWrite(
	{ app, ctx, commands, sessionId }: ToolExecutionContext,
	catalog: ContextualCatalog,
	item: Article | Category,
): Promise<void> {
	const revisions = app.agentManager.sessions.documentRevisions?.(sessionId);
	if (!revisions) return;
	const parser = await AgentArticleParser.open(app, ctx, commands, catalog, item, sessionId);
	const markdown = await parser.getMarkdownForAgent();
	revisions.recordWrite(
		DocumentRevisionStore.catalogItemKey(catalog.name, item.ref.path.value),
		await documentRevision(markdown, parser.fileHandles),
	);
}

export async function updateCatalogItem(
	app: Application,
	ctx: Context,
	catalog: ContextualCatalog,
	item: Article | Category,
	parser: AgentArticleParser,
	content: string,
	headingId?: string,
	authoredMarkdown?: string,
	copyTarget?: CopyTarget,
): Promise<CatalogItemUpdate> {
	assertItemChangeable(catalog, item);
	const agentMarkdown = headingId ? await parser.applyHeadingSectionEdit(headingId, content) : content;
	const parserContext = await app.parserContextFactory.fromArticle(
		item,
		catalog,
		convertContentToUiLanguage(ctx.contentLanguage || catalog.props.language),
	);
	if (copyTarget) {
		const canWrite = () => {
			copyTarget.signal?.throwIfAborted();
			return !hasPendingArticleWrite(catalog.name, copyTarget.path);
		};
		const copyWrite: NonNullable<ArticleAdapterContext["copyWrite"]> = { copiedPaths: [], postSave: [] };
		let saved = false;
		try {
			assert((await item.readFile()) === copyTarget.file && canWrite(), targetConflict(copyTarget.path));
			const body = await parser.applyChanges(agentMarkdown, authoredMarkdown, copyWrite);
			let parsedContent = await app.parser.parse(body, parserContext);
			const previousOrder = item.props.order;
			const updated = await item.updateContentIfUnchanged(
				body,
				parsedContent,
				{ body: parser.storageBody, file: copyTarget.file, path: copyTarget.path },
				canWrite,
				() => {
					saved = true;
				},
				copyWrite.props,
			);
			assert(updated, targetConflict(copyTarget.path));
			for (const task of copyWrite.postSave ?? []) await task();
			if (previousOrder !== item.props.order) {
				await item.events.emit("item-order-updated", { item });
				await item.parent?.sortItems("no-sort");
			}
			const fragments: FragmentRef[] = [];
			for (const edit of parser.fragmentEdits) fragments.push(...(await saveFragment(app, ctx, parser, edit)));
			if (fragments.length && canWrite()) {
				const beforeFragments = parsedContent;
				parsedContent = await app.parser.parse(body, parserContext);
				await item.parsedContent.write((cached) =>
					canWrite() && cached === beforeFragments ? parsedContent : cached,
				);
			}
			await parser.removeUnreferencedFiles();
			await item.events.emit("item-update-content", { item });
			return { parsedContent, fragments };
		} catch (error) {
			if (saved) throw new Error(`The article was saved. Read it again before retrying. ${String(error)}`);
			if (!copyWrite.copiedPaths.length) throw error;
			const remove = copyTarget.commands.article.resource.removeResource;
			const cleanup = await Promise.allSettled(
				copyWrite.copiedPaths.map((src) =>
					remove.do(
						remove.params(ctx, { src, catalogName: catalog.name, articlePath: copyTarget.path }, undefined),
					),
				),
			);
			const failed = copyWrite.copiedPaths.filter((_, index) => cleanup[index]?.status === "rejected");
			parser.copiedFiles.length = 0;
			if (failed.length)
				throw new Error(`${String(error)}. Some copied files could not be removed: ${failed.join(", ")}`);
			throw error;
		}
	}
	const storageBody = await parser.applyChanges(agentMarkdown, authoredMarkdown);
	const fragments: FragmentRef[] = [];
	for (const edit of parser.fragmentEdits) fragments.push(...(await saveFragment(app, ctx, parser, edit)));
	const parsedContent = await app.parser.parse(storageBody, parserContext);
	await item.updateContent(storageBody);
	await parser.removeUnreferencedFiles();
	await item.events.emit("item-update-content", { item });
	await item.parsedContent.write(() => parsedContent);
	return { parsedContent, fragments };
}

async function saveFragment(
	app: Application,
	ctx: Context,
	parser: AgentArticleParser,
	edit: FragmentEdit,
): Promise<FragmentRef[]> {
	const { catalog, article } = edit.resolved
		? await CatalogFragments.editable(app, ctx, edit.resolved)
		: await CatalogFragments.create(app, ctx, parser.catalog, edit.tag.id, edit.title);
	const fragmentParser = await parser.openEmbedded(catalog, article);
	const content = await fragmentParser.withFrontmatter(edit.body);
	const { fragments } = await updateCatalogItem(app, ctx, catalog, article, fragmentParser, content);
	const { copiedFiles, deletedFiles } = fragmentParser;
	const ref = await CatalogFragments.refOf(catalog, { article, owner: catalog }, edit.tag.id);
	return [{ ...ref, copiedFiles, deletedFiles }, ...fragments];
}

export async function updateCatalogItemInUi(
	item: Article | Category,
	parsedContent: Content,
	emitUpdate = true,
): Promise<void> {
	const editor = getEditorStore().editor;
	if (!editor || editor.isDestroyed || !editor.isEditable) {
		return;
	}

	const title = typeof item.props.title === "string" ? item.props.title : undefined;
	const tree = getArticleWithTitle(title ?? "", parsedContent.tree);
	const copyArticles = editor.extensionManager?.extensions?.find?.((ext) => ext.name === "copyArticles");
	const resourceService = copyArticles?.options?.resourceService as { clear?: () => void } | undefined;
	if (resourceService) {
		resourceService.clear?.();
	}

	replaceWithOutsideContent(editor, tree, {
		emitUpdate,
		meta: { ignoreDeleteNode: true, ignoreDeleteMark: true },
	});
}

export function withCopiedFiles(message: string, copiedFiles: CopiedFile[]): string {
	if (!copiedFiles.length) return message;
	return `${message}. Files already copied: ${JSON.stringify(copiedFiles)}`;
}
