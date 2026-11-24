import { expandQueryBySynonyms } from "./expandQueryBySynonyms";

/**
 * Searches for the typed query and for its variants made of the synonyms, and puts the answers together: what the
 * typed query found stays first and in its order, then what only the variants found, each result once.
 */
export const searchWithSynonyms = async <T extends { url: string }>(
	query: string,
	groups: string[][] | undefined,
	search: (query: string) => Promise<T[]>,
): Promise<T[]> => {
	const [typed, ...variants] = expandQueryBySynonyms(query, groups);
	const answers = await Promise.all([typed, ...variants].map((variant) => search(variant)));

	const seen = new Set<string>();
	const merged: T[] = [];
	for (const result of answers.flat()) {
		if (seen.has(result.url)) continue;
		seen.add(result.url);
		merged.push(result);
	}
	return merged;
};
