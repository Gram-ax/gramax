import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";

const resolveTerm = async (markup: Record<string, string>, context: PrivateParserContext) => {
	const term = context.getProp("terms")?.[markup.code];
	const description = typeof term === "string" ? term : term?.description;
	return {
		title: markup.title ?? term?.title ?? markup.code,
		summary: term?.summary ?? "",
		url: term?.url ?? null,
		children: description ? (await context.parser.parse(description, context)).tree : null,
	};
};

export default resolveTerm;
