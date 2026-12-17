export type TextPart = { text: string; match: boolean };

export const splitByQuery = (text: string, query: string): TextPart[] => {
	const needle = query.trim().toLowerCase();
	if (!needle) return [{ text, match: false }];
	const lower = text.toLowerCase();
	const parts: TextPart[] = [];
	let cursor = 0;
	for (let at = lower.indexOf(needle); at !== -1; at = lower.indexOf(needle, cursor)) {
		if (at > cursor) parts.push({ text: text.slice(cursor, at), match: false });
		parts.push({ text: text.slice(at, at + needle.length), match: true });
		cursor = at + needle.length;
	}
	if (cursor < text.length) parts.push({ text: text.slice(cursor), match: false });
	return parts;
};
