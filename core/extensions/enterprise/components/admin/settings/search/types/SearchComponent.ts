/** As GES keeps them in `search.yaml`. */
export interface SearchSettings {
	suggestions: SuggestionsSettings;
	synonyms: SynonymsSettings;
}

/** Turned off, the groups are kept and the portal searches without them. */
export interface SynonymsSettings {
	enabled: boolean;
	groups: string[][];
}

export interface SuggestionsSettings {
	enabled: boolean;
	limit: number;
	minUsers: number;
	days: number;
}

export type SuggestionsNumber = Exclude<keyof SuggestionsSettings, "enabled">;

/** GES checks the same ranges (`SUGGESTIONS_RANGES` in `services/core/Logic/EnterpriseConfig/Types/Search.ts`). */
export const SUGGESTIONS_RANGES: Record<SuggestionsNumber, { min: number; max: number }> = {
	limit: { min: 1, max: 10 },
	minUsers: { min: 2, max: 1000 },
	days: { min: 1, max: 365 },
};

export interface SynonymGroupDraft {
	id: number;
	words: string[];
}
