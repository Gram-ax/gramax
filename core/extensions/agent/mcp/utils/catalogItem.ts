import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { Article, Content } from "@core/FileStructue/Article/Article";
import { assertItemChangeable } from "@core/FileStructue/Catalog/CatalogBehavior";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { Category } from "@core/FileStructue/Category/Category";
import { getEditorStore } from "@core-ui/stores/EditorStore";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import getArticleWithTitle from "@ext/markdown/elements/article/edit/logic/getArticleWithTitle";
import { replaceWithOutsideContent } from "@ext/markdown/elements/video/edit/logic/videoUploads";
import type { AgentArticleParser } from "../parser";
import type { CopiedFile } from "../parser/adapters/adapter";

export async function updateCatalogItem(
	app: Application,
	ctx: Context,
	catalog: ContextualCatalog,
	item: Article | Category,
	parser: AgentArticleParser,
	content: string,
	headingId?: string,
): Promise<Content> {
	assertItemChangeable(catalog, item);
	const agentMarkdown = headingId ? await parser.applyHeadingSectionEdit(headingId, content) : content;
	const parserContext = await app.parserContextFactory.fromArticle(
		item,
		catalog,
		convertContentToUiLanguage(ctx.contentLanguage || catalog.props.language),
	);
	const storageBody = await parser.applyChanges(agentMarkdown);
	const parsedContent = await app.parser.parse(storageBody, parserContext);
	await item.updateContent(storageBody);
	await parser.removeUnreferencedFiles();
	await item.events.emit("item-update-content", { item });
	await item.parsedContent.write(() => parsedContent);
	return parsedContent;
}

export async function updateCatalogItemInUi(item: Article | Category, parsedContent: Content): Promise<void> {
	const editor = getEditorStore().editor;
	if (!editor || editor.isDestroyed) {
		return;
	}

	const title = typeof item.props.title === "string" ? item.props.title : undefined;
	const editTree = getArticleWithTitle(title ?? "", parsedContent.editTree);
	const copyArticles = editor.extensionManager?.extensions?.find?.((ext) => ext.name === "copyArticles");
	const resourceService = copyArticles?.options?.resourceService as { clear?: () => void } | undefined;
	if (resourceService) {
		resourceService.clear?.();
	}

	replaceWithOutsideContent(editor, editTree, {
		emitUpdate: true,
		meta: { ignoreDeleteNode: true, ignoreDeleteMark: true },
	});
}

export function withCopiedFiles(message: string, copiedFiles: CopiedFile[]): string {
	if (!copiedFiles.length) return message;
	return `${message}. Files already copied: ${JSON.stringify(copiedFiles)}`;
}
