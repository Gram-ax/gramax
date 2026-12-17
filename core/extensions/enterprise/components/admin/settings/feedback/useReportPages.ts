import type { ProcessedFields } from "@ext/enterprise/feedback/types";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ProcessedRow, ReportPage, ReportQuery } from "./reportTypes";

interface ReportPagesState<T> {
	rows: T[];
	nextCursor: number | null;
	isLoading: boolean;
	isLoadingMore: boolean;
}

const start = <T>(): ReportPagesState<T> => ({ rows: [], nextCursor: null, isLoading: true, isLoadingMore: false });

/** The rows of a report that pass the query, a page at a time; a change of the query starts over, the old rows staying
 * on the screen until the new ones come, so that the table does not blink. Nothing is asked until the report is
 * `ready`, and a report that turns ready again reads its rows anew. */
export const useReportPages = <T extends ProcessedRow>(
	load: (query: ReportQuery) => Promise<ReportPage<T> | null>,
	query: ReportQuery,
	ready: boolean,
) => {
	const [state, setState] = useState<ReportPagesState<T>>(start);
	const generation = useRef(0);

	useEffect(() => {
		const current = ++generation.current;
		if (!ready) return;
		setState((previous) =>
			previous.rows.length ? { ...previous, nextCursor: null, isLoadingMore: false } : start(),
		);
		void load(query).then((page) => {
			if (current !== generation.current) return;
			setState({
				rows: page?.items ?? [],
				nextCursor: page?.nextCursor ?? null,
				isLoading: false,
				isLoadingMore: false,
			});
		});
	}, [load, query, ready]);

	const loadMore = useCallback(() => {
		if (state.nextCursor === null || state.isLoadingMore) return;
		const current = generation.current;
		setState((previous) => ({ ...previous, isLoadingMore: true }));
		void load({ ...query, cursor: state.nextCursor }).then((page) => {
			if (current !== generation.current) return;
			setState((previous) => ({
				rows: [...previous.rows, ...(page?.items ?? [])],
				nextCursor: page?.nextCursor ?? null,
				isLoading: false,
				isLoadingMore: false,
			}));
		});
	}, [load, query, state.nextCursor, state.isLoadingMore]);

	/** The rows keep their place after a mark, even when the status filter no longer passes them. */
	const markProcessed = useCallback((ids: string[], processed: boolean, mark: ProcessedFields) => {
		const marked = new Set(ids);
		setState((previous) => ({
			...previous,
			rows: previous.rows.map((row) => (marked.has(row.id) ? { ...row, processed, ...mark } : row)),
		}));
	}, []);

	return { ...state, loadMore, markProcessed };
};
