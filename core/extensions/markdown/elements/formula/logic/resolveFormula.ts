import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";

const resolveFormula = async (markup: Record<string, string>, context: PrivateParserContext) => ({
	content: await context.parser.getRenderMarkdownIt(markup.content),
	latex: markup.content,
});

export default resolveFormula;
