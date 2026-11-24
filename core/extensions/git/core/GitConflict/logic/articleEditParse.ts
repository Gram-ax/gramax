import type { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import { createPrivateParserContext } from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import type { JSONContent } from "@tiptap/core";

/** Parses an article's markdown with the article's own context: images and links register against it. */
export type ArticleEditParse = (article: Article, markdown: string) => Promise<JSONContent>;

const articleEditParse =
	(parser: MarkdownParser, contexts: ParserContextFactory, catalog: ReadonlyCatalog): ArticleEditParse =>
	async (article, markdown) => {
		const context = await contexts.fromArticle(
			article,
			catalog,
			convertContentToUiLanguage(catalog.props.language),
		);
		return parser.editParse(markdown, createPrivateParserContext(context));
	};

export default articleEditParse;
