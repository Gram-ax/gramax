import { useCallback, useEffect, useMemo, useState } from "react";
import { SUGGESTIONS_RANGES, type SuggestionsNumber, type SuggestionsSettings } from "../types/SearchComponent";

type Draft = { enabled: boolean } & Record<SuggestionsNumber, string>;

const NUMBERS = Object.keys(SUGGESTIONS_RANGES) as SuggestionsNumber[];

const toDraft = (settings: SuggestionsSettings): Draft => ({
	enabled: settings.enabled,
	limit: String(settings.limit),
	minUsers: String(settings.minUsers),
	days: String(settings.days),
});

const isInRange = (text: string, key: SuggestionsNumber) => {
	const value = Number(text);
	return (
		text.trim() !== "" &&
		Number.isInteger(value) &&
		value >= SUGGESTIONS_RANGES[key].min &&
		value <= SUGGESTIONS_RANGES[key].max
	);
};

export const useSuggestionsDraft = (saved: SuggestionsSettings | undefined) => {
	const [draft, setDraft] = useState<Draft | null>(() => (saved ? toDraft(saved) : null));

	useEffect(() => {
		if (saved) setDraft(toDraft(saved));
	}, [saved]);

	const invalid = useMemo(() => new Set(draft ? NUMBERS.filter((key) => !isInRange(draft[key], key)) : []), [draft]);

	const settings = useMemo<SuggestionsSettings | undefined>(
		() =>
			draft && {
				enabled: draft.enabled,
				limit: Number(draft.limit),
				minUsers: Number(draft.minUsers),
				days: Number(draft.days),
			},
		[draft],
	);

	// A turned off section hides its fields, so a wrong number there would block saving with no reason in sight.
	const setEnabled = useCallback(
		(enabled: boolean) =>
			setDraft((prev) => {
				if (!prev) return prev;
				const next = { ...prev, enabled };
				if (enabled || !saved) return next;
				const restored = toDraft(saved);
				for (const key of NUMBERS) if (!isInRange(prev[key], key)) next[key] = restored[key];
				return next;
			}),
		[saved],
	);
	const setNumber = useCallback(
		(key: SuggestionsNumber, text: string) => setDraft((prev) => prev && { ...prev, [key]: text }),
		[],
	);
	const discard = useCallback(() => {
		if (saved) setDraft(toDraft(saved));
	}, [saved]);

	return { draft, settings, invalid, setEnabled, setNumber, discard };
};

export type SuggestionsDraft = ReturnType<typeof useSuggestionsDraft>;
