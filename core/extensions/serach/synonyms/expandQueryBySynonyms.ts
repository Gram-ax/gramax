import { normalizeSynonym } from "./normalizeSynonym";

/** The most queries one search is made of: the typed one and its variants. */
export const MAX_QUERY_VARIANTS = 6;
/** A word of the query is taken for a dictionary word with up to this many letters more (a plural, a case). */
const MAX_ENDING_LENGTH = 2;

type Entry = { tokens: string[]; group: number };

const indexes = new WeakMap<string[][], Map<string, Entry[]>>();

const tokensOf = (text: string) => normalizeSynonym(text).split(" ").filter(Boolean);

const sameWord = (queryToken: string, word: string) =>
	queryToken === word || (queryToken.startsWith(word) && queryToken.length - word.length <= MAX_ENDING_LENGTH);

/** Entries of the dictionary by the first token of the word or phrase, longest phrases first. */
const indexOf = (groups: string[][]) => {
	let index = indexes.get(groups);
	if (index) return index;
	index = new Map();
	groups.forEach((group, groupIndex) => {
		for (const word of group) {
			const tokens = tokensOf(word);
			if (!tokens.length) continue;
			const entries = index.get(tokens[0]) ?? [];
			entries.push({ tokens, group: groupIndex });
			index.set(tokens[0], entries);
		}
	});
	for (const entries of index.values()) entries.sort((a, b) => b.tokens.length - a.tokens.length);
	indexes.set(groups, index);
	return index;
};

/**
 * The typed query first, then copies of it with one word or phrase of a synonym group put in place of another of
 * the same group. A word of the query counts for a dictionary word by its beginning, so "вклады" finds "вклад";
 * "дох" does not find "доходность". Nothing to expand: just the typed query.
 */
export const expandQueryBySynonyms = (query: string, groups: string[][] | undefined): string[] => {
	if (!groups?.length) return [query];
	const words = query.trim().split(/\s+/).filter(Boolean);
	const tokens = words.map((word) => normalizeSynonym(word));
	const index = indexOf(groups);
	const variants: string[] = [];

	for (let start = 0; start < tokens.length && variants.length < MAX_QUERY_VARIANTS - 1; start++) {
		const entry = firstEntry(index, tokens, start);
		if (!entry) continue;
		const before = words.slice(0, start);
		const after = words.slice(start + entry.tokens.length);
		for (const replacement of groups[entry.group]) {
			if (variants.length >= MAX_QUERY_VARIANTS - 1) break;
			if (tokensOf(replacement).join(" ") === entry.tokens.join(" ")) continue;
			variants.push([...before, replacement.trim(), ...after].join(" "));
		}
		start += entry.tokens.length - 1;
	}
	return [query, ...new Set(variants)];
};

const firstEntry = (index: Map<string, Entry[]>, tokens: string[], start: number): Entry | undefined => {
	const token = tokens[start];
	// The dictionary word is a beginning of the query token with at most MAX_ENDING_LENGTH letters cut off.
	for (let cut = 0; cut <= MAX_ENDING_LENGTH && token.length - cut > 0; cut++) {
		const entries = index.get(token.slice(0, token.length - cut));
		const found = entries?.find((entry) =>
			entry.tokens.every(
				(word, offset) => start + offset < tokens.length && sameWord(tokens[start + offset], word),
			),
		);
		if (found) return found;
	}
	return undefined;
};
