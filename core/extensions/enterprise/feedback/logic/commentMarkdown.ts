import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import { limitCommentContent } from "@ext/enterprise/feedback/logic/commentMarkup";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import { createPrivateParserContext } from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import type { JSONContent } from "@tiptap/core";

export interface CommentMarkdown {
	write(content: JSONContent[]): Promise<string>;
	read(text: string): Promise<JSONContent[]>;
}

const asPlainText = (text: string): JSONContent[] => [
	{ type: "paragraph", ...(text && { content: [{ type: "text", text }] }) },
];

export const commentMarkdown = (
	app: Application,
	ctx: Context,
	catalog: ContextualCatalog,
	article: Article,
): CommentMarkdown => {
	let context: Promise<ParserContext> | undefined;
	const parserContext = () => {
		context ??= app.parserContextFactory.fromArticle(
			article,
			catalog,
			convertContentToUiLanguage(ctx.contentLanguage || catalog.props.language),
		);
		return context;
	};

	return {
		async write(content) {
			const context = await parserContext();
			return context.formatter.render({ type: "doc", content: limitCommentContent(content) }, context);
		},
		async read(text) {
			const context = await parserContext();
			try {
				const parsed = await context.parser.editParse(text, createPrivateParserContext(context));
				return limitCommentContent(parsed.content ?? []);
			} catch {
				return asPlainText(text);
			}
		},
	};
};
