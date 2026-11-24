/**
 * The same comparison GES makes when it stores the words (`services/core/Logic/EnterpriseConfig/Types/Synonyms.ts`)
 * — keep them in sync.
 */
export const normalizeSynonym = (word: string): string =>
	word.trim().toLowerCase().replaceAll("ё", "е").replace(/\s+/g, " ");
