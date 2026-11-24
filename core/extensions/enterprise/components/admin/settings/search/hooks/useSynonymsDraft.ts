import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SynonymGroupDraft, SynonymsSettings } from "../types/SearchComponent";
import { findRepeatedSynonyms, MAX_SYNONYM_LENGTH, normalizeSynonym, toStoredGroups } from "../utils/normalizeSynonym";

export const useSynonymsDraft = (saved: SynonymsSettings | undefined) => {
	const nextId = useRef(0);
	const toDrafts = useCallback(
		(groups: string[][]): SynonymGroupDraft[] => groups.map((words) => ({ id: nextId.current++, words })),
		[],
	);

	const [enabled, setEnabled] = useState(saved?.enabled ?? true);
	const [drafts, setDrafts] = useState<SynonymGroupDraft[]>(() => toDrafts(saved?.groups ?? []));
	const [query, setQuery] = useState("");
	// Groups the user has touched stay on the screen whatever the search says, or they would vanish under the hands.
	const [touched, setTouched] = useState<ReadonlySet<number>>(new Set());

	useEffect(() => {
		if (!saved) return;
		setEnabled(saved.enabled);
		setDrafts(toDrafts(saved.groups));
		setTouched(new Set());
	}, [saved, toDrafts]);

	const stored = useMemo(() => toStoredGroups(drafts.map((d) => d.words)), [drafts]);
	const settings = useMemo<SynonymsSettings>(() => ({ enabled, groups: stored }), [enabled, stored]);
	const repeated = useMemo(() => findRepeatedSynonyms(drafts.map((d) => d.words)), [drafts]);
	const hasTooLong = useMemo(() => drafts.some((d) => d.words.some((w) => w.length > MAX_SYNONYM_LENGTH)), [drafts]);

	const normalizedQuery = normalizeSynonym(query);
	const shownDrafts = useMemo(
		() =>
			normalizedQuery
				? drafts.filter(
						(d) =>
							touched.has(d.id) ||
							d.words.length === 0 ||
							d.words.some((w) => normalizeSynonym(w).includes(normalizedQuery)),
					)
				: drafts,
		[drafts, normalizedQuery, touched],
	);

	const addGroup = useCallback(() => {
		const id = nextId.current++;
		setQuery("");
		setTouched((prev) => new Set(prev).add(id));
		setDrafts((prev) => [...prev, { id, words: [] }]);
	}, []);

	const removeGroup = useCallback((id: number) => setDrafts((prev) => prev.filter((d) => d.id !== id)), []);

	const changeWords = useCallback((id: number, words: string[]) => {
		setTouched((prev) => new Set(prev).add(id));
		setDrafts((prev) =>
			prev.map((d) => (d.id === id ? { ...d, words: [...new Set(words.map(normalizeSynonym))] } : d)),
		);
	}, []);

	const discard = useCallback(() => {
		if (!saved) return;
		setEnabled(saved.enabled);
		setDrafts(toDrafts(saved.groups));
	}, [saved, toDrafts]);

	return {
		drafts: shownDrafts,
		hasGroups: drafts.length > 0,
		settings,
		setEnabled,
		isValid: repeated.size === 0 && !hasTooLong,
		query,
		setQuery,
		repeated,
		addGroup,
		removeGroup,
		changeWords,
		discard,
	};
};

export type SynonymsDraft = ReturnType<typeof useSynonymsDraft>;
