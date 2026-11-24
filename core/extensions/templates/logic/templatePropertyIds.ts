import MdParser from "@ext/markdown/core/Parser/MdParser/MdParser";
import getTagElementRenderModels from "@ext/markdown/core/render/logic/getRenderElements/getTagElementRenderModels";
import parse from "@ext/markdown/core/render/logic/Markdoc/src/parser";
import Tokenizer from "@ext/markdown/core/render/logic/Markdoc/src/tokenizer";

export const templatePropertyIds = (content: string): Set<string> => {
	const tags = getTagElementRenderModels();
	const markdown = new MdParser({ tags }).preParse(content);
	const ast = parse(new Tokenizer({ linkify: false }, tags).tokenize(markdown));
	const ids = new Set<string>();
	for (const node of ast.walk()) {
		if (
			(node.tag === "inline-property" || node.tag === "block-property") &&
			typeof node.attributes.bind === "string"
		)
			ids.add(node.attributes.bind);
	}
	return ids;
};
