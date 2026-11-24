import { normalizeSynonym } from "@ext/serach/synonyms/normalizeSynonym";

// The comparison itself lives with the search that uses it; the page and GES make the same one.
export { normalizeSynonym };

/** GES refuses a longer word (`MAX_SYNONYM_LENGTH` in `services/core/Logic/EnterpriseConfig/Types/Synonyms.ts`). */
export const MAX_SYNONYM_LENGTH = 100;

/** The words that stand in more than one group, as they are stored. */
export const findRepeatedSynonyms = (groups: string[][]): Set<string> => {
	const seen = new Set<string>();
	const repeated = new Set<string>();
	for (const group of groups) {
		for (const word of new Set(group.map(normalizeSynonym).filter(Boolean))) {
			if (seen.has(word)) repeated.add(word);
			seen.add(word);
		}
	}
	return repeated;
};

/** What GES stores for these groups: words normalized, repeats inside a group and empty groups dropped. */
export const toStoredGroups = (groups: string[][]): string[][] =>
	groups
		.map((group) => [...new Set(group.map(normalizeSynonym).filter(Boolean))])
		.filter((group) => group.length > 0);
