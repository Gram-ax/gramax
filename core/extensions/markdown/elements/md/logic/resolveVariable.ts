import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";

const resolveVariable = (markup: Record<string, string>, context: PrivateParserContext) => {
	const path = markup.name.replace(/^\$/, "").split(".");
	const value = path.reduce((scope, key) => scope?.[key], context.getProp("variables") ?? {});
	return { value: value === undefined || value === null ? null : String(value) };
};

export default resolveVariable;
