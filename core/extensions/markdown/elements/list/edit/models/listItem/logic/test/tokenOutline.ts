import getTagElementRenderModels from "@ext/markdown/core/render/logic/getRenderElements/getTagElementRenderModels";
import { type Token, Tokenizer } from "@ext/markdown/core/render/logic/Markdoc";

const SHORT_NAMES: Record<string, string> = {
	bullet_list: "ul",
	ordered_list: "ol",
	list_item: "li",
	paragraph: "p",
	blockquote: "quote",
};

const blockName = (token: Token): string => {
	const type = token.type.replace(/_open$/, "");
	const name = type === "tag" ? token.meta.tag : (SHORT_NAMES[type] ?? type);
	const attrs = token.attrs?.map(([key, value]) => `${key}=${value}`).join(",");
	return attrs ? `${name}[${attrs}]` : name;
};

/** The blocks the tokenizer makes of `markdown`, on one line: `ol(li(p("text")))`, attributes in brackets. */
export const tokenOutline = (markdown: string): string =>
	new Tokenizer({ linkify: false }, getTagElementRenderModels())
		.tokenize(markdown)
		.map((token) => {
			if (token.nesting === 1) return `${blockName(token)}(`;
			if (token.nesting === -1) return ")";
			if (token.type === "inline") return JSON.stringify(token.children.map((child) => child.content).join(""));
			return blockName(token);
		})
		.join(" ")
		.replace(/\( /g, "(")
		.replace(/ \)/g, ")");
