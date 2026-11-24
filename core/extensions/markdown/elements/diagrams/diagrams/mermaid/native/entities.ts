const ENCODED_ENTITY = /ﬂ°(°?)(\w+)¶ß/g;
const NAMED_ENTITIES: Record<string, string> = { quot: '"', amp: "&", lt: "<", gt: ">", apos: "'", nbsp: " " };

const MAX_CODE_POINT = 0x10ffff;

// A name beyond the common few is read the way the browser reads it; without a document it stays an entity.
const decodeNamedEntity = (name: string) => {
	if (NAMED_ENTITIES[name]) return NAMED_ENTITIES[name];
	if (typeof document === "undefined") return `&${name};`;
	const textarea = document.createElement("textarea");
	textarea.innerHTML = `&${name};`;
	return textarea.value;
};

// Mermaid replaces `#35;` and `#quot;` with markers while parsing and decodes them only in its own SVG.
export const decodeEntities = (text: string) =>
	text.replace(ENCODED_ENTITY, (_, numeric: string, code: string) => {
		if (!numeric) return decodeNamedEntity(code);
		const point = Number(code);
		return point <= MAX_CODE_POINT ? String.fromCodePoint(point) : `#${code};`;
	});

// Back to the code as written: mermaid swaps `#35;` and `#quot;` for markers while parsing.
export const encodeEntities = (text: string) => text.replace(ENCODED_ENTITY, (_, __, code: string) => `#${code};`);
