import { findConditionSource } from "@ext/conditions/logic/resolveCondition";
import type { ConditionSource, ConditionValue } from "@ext/conditions/logic/types";
import { useState } from "react";

interface DraftState {
	sourceId: string | undefined;
	selectedBySource: Record<string, readonly string[]>;
	touched: boolean;
}

const createDraft = (sources: ConditionSource[], value: ConditionValue): DraftState => {
	const source = findConditionSource(sources, value);
	if (!source) return { sourceId: undefined, selectedBySource: {}, touched: false };
	const live = source.options.filter((option) => value?.includes(option.id)).map((option) => option.id);
	return { sourceId: source.id, selectedBySource: { [source.id]: live }, touched: false };
};

export const useConditionDraft = (sources: ConditionSource[], value: ConditionValue) => {
	const [draft, setDraft] = useState(() => createDraft(sources, value));
	const source = sources.find((candidate) => candidate.id === draft.sourceId);
	const selected = (draft.sourceId && draft.selectedBySource[draft.sourceId]) || [];

	const selectSource = (sourceId: string) => setDraft((prev) => ({ ...prev, sourceId }));

	const toggle = (optionId: string, checked: boolean) =>
		setDraft((prev) => {
			if (!prev.sourceId) return prev;
			const current = prev.selectedBySource[prev.sourceId] ?? [];
			const next = checked ? [...current, optionId] : current.filter((id) => id !== optionId);
			return { ...prev, touched: true, selectedBySource: { ...prev.selectedBySource, [prev.sourceId]: next } };
		});

	const result = source?.options.filter((option) => selected.includes(option.id)).map((option) => option.id) ?? [];

	return { source, selected, selectSource, toggle, result, touched: draft.touched };
};
