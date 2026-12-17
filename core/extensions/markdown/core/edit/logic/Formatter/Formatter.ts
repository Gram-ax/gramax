import { createEventEmitter } from "@core/Event/EventEmitter";
import getGlobalFormatters from "@ext/markdown/core/edit/logic/Formatter/Formatters/getGlobalFormatters";
import trimEndEmptyParagraphs from "@ext/markdown/core/edit/logic/Formatter/Utils/trimEndEmptyParagraphs";
import trimLineEnds from "@ext/markdown/core/edit/logic/Formatter/Utils/trimLineEnds";
import MdParser from "@ext/markdown/core/Parser/MdParser/MdParser";
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import { createPrivateParserContext } from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import getTagElementRenderModels from "@ext/markdown/core/render/logic/getRenderElements/getTagElementRenderModels";
import type { Schema } from "@ext/markdown/core/render/logic/Markdoc";
import commentModifyFormatters from "@ext/markdown/elements/comment/edit/logic/commentModifyFormatters";
import inlineCommentFormatterTransformer from "@ext/markdown/elements/comment/edit/logic/inlineCommentFormatterTransformer";
import filesFormatterTransformer from "@ext/markdown/elements/file/edit/logic/filesFormatterTransformer";
import type { JSONContent } from "@tiptap/core";
import { Node } from "prosemirror-model";
import { ProsemirrorMarkdownSerializer } from "../Prosemirror";
import JSONTransformer from "../Prosemirror/JSONTransformer";
import { getSchema } from "../Prosemirror/schema";
import type FormatterEvents from "./FormatterEvents";
import getMarkFormatters from "./Formatters/getMarkFormatters";
import getNodeFormatters from "./Formatters/getNodeFormatters";

class MarkdownFormatter {
	private _events = createEventEmitter<FormatterEvents>();

	get events() {
		return this._events;
	}

	async render(tree: JSONContent, context?: ParserContext): Promise<string> {
		const markdown = await this._render(tree, context);
		await this._events.emit("render", { context, tree, markdown });
		return markdown;
	}

	private async _render(tree: JSONContent, context?: ParserContext): Promise<string> {
		const content = tree.content;
		if (content?.length === 1 && content?.[0]?.type === "paragraph" && !content?.[0]?.content) return "";
		const trimmedTree = { ...tree, content: trimEndEmptyParagraphs(content) };

		const transformedTree = JSONTransformer.transform(trimmedTree, [
			filesFormatterTransformer,
			inlineCommentFormatterTransformer,
		]);
		const markdownSerializer = new ProsemirrorMarkdownSerializer(
			getNodeFormatters(context, [commentModifyFormatters]),
			getMarkFormatters(context),
			getGlobalFormatters(context),
		);
		const markdown = await markdownSerializer.serialize(Node.fromJSON(getSchema(), transformedTree));
		const privateContext = context ? createPrivateParserContext(context) : undefined;
		const tags: Record<string, Schema> = getTagElementRenderModels(privateContext);
		const mdParser = new MdParser({ tags });
		return trimLineEnds(mdParser.backParse(markdown));
	}
}

export default MarkdownFormatter;
