import tagToJsonContent from "@ext/markdown/core/Parser/tagToJsonContent";
import type { JSONContent } from "@tiptap/core";

export default class SimpleMarkdownParser {
	async parse(source: string): Promise<JSONContent> {
		const Markdoc = await import("../render/logic/Markdoc");

		const ast = Markdoc.parse(source);
		return tagToJsonContent(await Markdoc.transform(ast))[0] as JSONContent;
	}
}
