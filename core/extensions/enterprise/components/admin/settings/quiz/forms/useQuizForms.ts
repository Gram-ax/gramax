import type { QuizMode } from "@ext/quiz/models/types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { QuizFormSummary } from "../types/QuizComponentTypes";
import { filterForms, flattenForms } from "./formRows";
import { useCachedQuizForms } from "./useCachedQuizForms";

type FormsLoad = { status: "loading" } | { status: "error" } | { status: "ready"; forms: QuizFormSummary[] };

const UNAVAILABLE: FormsLoad = { status: "ready", forms: [] };

const useFormsLoad = (enabled: boolean) => {
	const loadForms = useCachedQuizForms();
	const [load, setLoad] = useState<FormsLoad>(() => (enabled ? { status: "loading" } : UNAVAILABLE));
	const cancelRef = useRef(() => {});

	const start = useCallback(
		(fresh: boolean) => {
			cancelRef.current();
			if (!enabled) return setLoad(UNAVAILABLE);
			let cancelled = false;
			cancelRef.current = () => {
				cancelled = true;
			};
			setLoad({ status: "loading" });
			loadForms(fresh).then(
				(forms) => !cancelled && setLoad({ status: "ready", forms }),
				() => !cancelled && setLoad({ status: "error" }),
			);
		},
		[loadForms, enabled],
	);

	useEffect(() => {
		start(false);
		return () => cancelRef.current();
	}, [start]);

	const retry = useCallback(() => start(true), [start]);

	return { load, retry };
};

export const useQuizForms = (enabled: boolean) => {
	const { load, retry } = useFormsLoad(enabled);
	const [search, setSearch] = useState("");
	const [type, setType] = useState<QuizMode | null>(null);
	const [expandedIds, setExpandedIds] = useState<ReadonlySet<number>>(new Set());

	const visibleForms = useMemo(
		() => (load.status === "ready" ? filterForms(load.forms, { search, types: type ? [type] : [] }) : []),
		[load, search, type],
	);
	const rows = useMemo(() => flattenForms(visibleForms, expandedIds), [visibleForms, expandedIds]);
	const allExpanded = visibleForms.length > 0 && visibleForms.every((form) => expandedIds.has(form.articleId));

	const toggle = useCallback((articleId: number) => {
		setExpandedIds((prev) => {
			const next = new Set(prev);
			if (!next.delete(articleId)) next.add(articleId);
			return next;
		});
	}, []);

	const toggleAll = useCallback(() => {
		setExpandedIds(allExpanded ? new Set() : new Set(visibleForms.map((form) => form.articleId)));
	}, [allExpanded, visibleForms]);

	const titleOf = useCallback(
		(articleId: number) =>
			(load.status === "ready" && load.forms.find((form) => form.articleId === articleId)?.title) || "",
		[load],
	);

	return {
		status: load.status,
		retry,
		rows,
		search,
		setSearch,
		type,
		setType,
		allExpanded,
		toggle,
		toggleAll,
		titleOf,
	};
};
