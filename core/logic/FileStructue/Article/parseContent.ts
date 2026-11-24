import { dropLeadingHeader, leadingHeader } from "@core/FileStructue/Article/leadingHeader";
import type { ArticleFilter } from "@core/FileStructue/Catalog/Catalog";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { Category } from "@core/FileStructue/Category/Category";
import conflictAuthor from "@ext/git/core/GitConflict/logic/conflictAuthor";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import containsGitConflict, {
	applyGitConflictMetadata,
} from "@ext/markdown/elements/gitConflict/edit/logic/containsGitConflict";
import RuleProvider from "@ext/rules/RuleProvider";
import type MarkdownParser from "../../../extensions/markdown/core/Parser/Parser";
import type ParserContextFactory from "../../../extensions/markdown/core/Parser/ParserContext/ParserContextFactory";
import type Context from "../../Context/Context";
import { ItemType } from "../Item/ItemType";
import type { Article, Content } from "./Article";
import { awaitPendingArticleWrite } from "./pendingArticleWrite";

export const getChildLinks = (category: Category, catalog: ReadonlyCatalog, filters: ArticleFilter[]) => {
	const items = category.items.filter((i) => !filters || filters.every((f) => f(i as Article, catalog)));
	if (items.length === 0) return "";
	return "[view:hierarchy=none::::List]";
};

/** A category without text of its own renders a list of its children in place of content. */
export const showsChildLinks = (article: Article, rawContent: string) =>
	article.type === ItemType.category && !rawContent?.trim?.() && !article.props.template;

const getArticleConflictContext = async (article: Article, catalog: ReadonlyCatalog | undefined) => {
	const conflictManifest = catalog?.repo?.conflictManifest;
	if (!conflictManifest) return null;
	let repoPath: string;
	try {
		repoPath = catalog.getRepositoryRelativePath(article.ref).value;
	} catch {
		return null;
	}
	const conflict = (await conflictManifest.read()).files[repoPath];
	const repositoryState = (await catalog.repo.getState()).inner;
	const activeConflict =
		repositoryState.value === "mergeConflict" || repositoryState.value === "stashConflict"
			? repositoryState.data.conflictFiles.find((file) => file.path === repoPath)
			: undefined;
	return {
		conflict,
		conflictManifest,
		incomingCommit: conflictAuthor(conflict) ?? conflictAuthor(activeConflict),
		repoPath,
	};
};

const hydrateCachedConflictMetadata = async (article: Article, catalog: ReadonlyCatalog | undefined) => {
	const hasConflict = await article.parsedContent.read((content) =>
		content?.editTree ? containsGitConflict(content.editTree) : false,
	);
	if (!hasConflict) return;
	const conflictContext = await getArticleConflictContext(article, catalog);
	if (!conflictContext?.incomingCommit) return;
	await article.parsedContent.write((content) => {
		if (content?.editTree) applyGitConflictMetadata(content.editTree, conflictContext.incomingCommit);
		return content;
	});
};

export const articleParserContext = (
	article: Article,
	catalog: ReadonlyCatalog,
	ctx: Context,
	parserContextFactory: ParserContextFactory,
) =>
	parserContextFactory.fromArticle(
		article,
		catalog,
		convertContentToUiLanguage(ctx.contentLanguage || catalog?.props?.language),
	);

/**
 * `parseContent` without its wait, for the write itself. A write that parses what it has just written
 * is one of the writes that wait is for, so it would be waiting for itself.
 */
export async function parseWrittenContent(
	article: Article,
	catalog: ReadonlyCatalog,
	ctx: Context,
	parser: MarkdownParser,
	parserContextFactory: ParserContextFactory,
	requestUrl?: string,
): Promise<Content> {
	const markCurrent = article.beginParse();
	const cached = (await article.parsedContent.isNull()) ? null : await article.parsedContent.read((p) => p);
	const current = article.isParseStale() ? null : cached;
	const rawContent = await article.getContent();

	if (article.type === ItemType.article && current) {
		await hydrateCachedConflictMetadata(article, catalog);
		return current;
	}
	if (article.type === ItemType.category && current && rawContent?.trim?.()) return current;

	const context = await articleParserContext(article, catalog, ctx, parserContextFactory);

	let parsed: Content;
	await article.parsedContent.write(async () => {
		const filters = new RuleProvider(ctx).getItemFilters();
		const content = showsChildLinks(article, rawContent)
			? getChildLinks(article as Category, catalog, filters)
			: rawContent;

		parsed = await parser.parse(content, context, requestUrl);
		const conflictContext = await getArticleConflictContext(article, catalog);
		if (conflictContext?.incomingCommit && containsGitConflict(parsed.editTree)) {
			applyGitConflictMetadata(parsed.editTree, conflictContext.incomingCommit);
		}
		const header = leadingHeader(parsed);
		if (header && !article.titleInFrontmatter) {
			dropLeadingHeader(parsed);
			article.props.title = header;
		}
		markCurrent();
		return parsed;
	});
	return parsed;
}

/** Use the content it resolves to: the copy cached on the article may be dropped or replaced right after. */
async function parseContent(
	article: Article,
	catalog: ReadonlyCatalog,
	ctx: Context,
	parser: MarkdownParser,
	parserContextFactory: ParserContextFactory,
	requestUrl?: string,
): Promise<Content | undefined> {
	if (!article) return;
	await awaitPendingArticleWrite(catalog?.name, article.ref.path.value);
	return parseWrittenContent(article, catalog, ctx, parser, parserContextFactory, requestUrl);
}

export default parseContent;
