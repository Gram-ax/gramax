import { limitCommentContent } from "@ext/enterprise/feedback/logic/commentMarkup";
import ParserEventHandlers from "@ext/markdown/core/Parser/events/ParserEventHandlers";
import Parser from "@ext/markdown/core/Parser/Parser";
import type { JSONContent } from "@tiptap/core";

const asPlainText = (text: string): JSONContent[] => [
	{ type: "paragraph", ...(text && { content: [{ type: "text", text }] }) },
];

/** The markdown GES keeps, as the portal shows it under the article: the same parser and the same allowed marks. */
export const commentContent = async (markdown: string): Promise<JSONContent[]> => {
	try {
		const parser = new Parser();
		new ParserEventHandlers(parser).mount();
		return limitCommentContent((await parser.editParse(markdown)).content ?? []);
	} catch {
		// A text the parser refuses is still shown, as plain text, like the portal does.
		return asPlainText(markdown);
	}
};
