import { extractHeader } from "@core/FileStructue/Article/extractHeader";
import type { ArticleFilter } from "@core/FileStructue/Catalog/Catalog";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { Category } from "@core/FileStructue/Category/Category";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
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

	if (article.type === ItemType.article && current) return current;
	if (article.type === ItemType.category && current && rawContent?.trim?.()) return current;

	const context = await parserContextFactory.fromArticle(
		article,
		catalog,
		convertContentToUiLanguage(ctx.contentLanguage || catalog?.props?.language),
	);

	let parsed: Content;
	await article.parsedContent.write(async () => {
		const filters = new RuleProvider(ctx).getItemFilters();
		const content =
			article.type === ItemType.category && !rawContent?.trim?.() && !article.props.template
				? getChildLinks(article as Category, catalog, filters)
				: rawContent;

		parsed = await parser.parse(content, context, requestUrl);
		if (!article.props.title) {
			const header = extractHeader(parsed);
			if (header) article.props.title = header;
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
