import getChildTextId from "./getChildTextId";

// biome-ignore lint/suspicious/noExplicitAny: token type is not yet defined
type Token = any;

const headingText = (inline: Token): string =>
	(inline?.children ?? [])
		.filter((child: Token) => child.type === "text" || child.type === "code_inline")
		.map((child: Token) => child.content)
		.join("");

const assignHeadingIds = (tokens: Token[], usedIds: Set<string>): Token[] => {
	tokens.forEach((token, index) => {
		if (token.type !== "heading_open") return;
		if (token.attrs?.id) {
			usedIds.add(token.attrs.id);
			return;
		}
		const baseId = getChildTextId(headingText(tokens[index + 1]));
		let id = baseId;
		for (let suffix = 1; usedIds.has(id); suffix++) id = `${baseId}-${suffix}`;
		usedIds.add(id);
		token.meta = { ...token.meta, autoId: id };
	});
	return tokens;
};

export default assignHeadingIds;
