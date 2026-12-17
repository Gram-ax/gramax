import { deepEqual } from "@core/utils/deepEqual";
import { isAbortError } from "@core/utils/isAbortError";
import useWatch from "@core-ui/hooks/useWatch";
import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";
import type { SettledQuery } from "@ext/serach/components/hooks/useSearchQuery";
import type { SearchGateway } from "@ext/serach/components/model/searchGateway";
import { canSearch, type SearchParams } from "@ext/serach/components/model/searchParams";
import { SearchRequestError } from "@ext/serach/components/model/searchRequestError";
import { parseChatResponse, type SearchData } from "@ext/serach/components/model/searchResponse";
import type { RowSearchResult } from "@ext/serach/utils/SearchRowsModel";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export interface UseSearchRequestArgs {
	gateway: SearchGateway;
	params: SearchParams;
	catalogView?: CatalogView;
	query: SettledQuery;
	enabled: boolean;
	onResults?: (query: string, rows: RowSearchResult[]) => void;
	onError?: (error: unknown) => void;
}

export interface UseSearchRequestResult {
	data: SearchData | null;
	error: unknown;
	/** Refreshes the same query when the search index changes. */
	reload: () => void;
}

export const useSearchRequest = (args: UseSearchRequestArgs): UseSearchRequestResult => {
	const { params, query, enabled } = args;
	const [data, setData] = useState<SearchData | null>(null);
	const [error, setError] = useState<unknown>(null);
	const argsRef = useRef(args);
	argsRef.current = args;
	const refreshRef = useRef<() => void>();
	const reload = useCallback(() => {
		refreshRef.current?.();
	}, []);

	const target = useMemo(() => ({ params, query, catalogView: args.catalogView }), [params, query, args.catalogView]);
	// Marks the target a request has run to completion for, so reopening the dialog
	// does not repeat a search that already answered — but does retry an aborted one.
	const completedRef = useRef<object | null>(null);
	const rowsRef = useRef<RowSearchResult[]>();

	useWatch(() => {
		completedRef.current = null;
		rowsRef.current = undefined;
		setData(null);
		setError(null);
	}, [target]);

	useEffect(() => {
		if (!enabled || !canSearch(params, query.value)) return;

		const controller = new AbortController();
		let running = false;
		let refreshPending = false;

		const complete = () => {
			completedRef.current = target;
		};

		const run = async () => {
			const { gateway, onResults, onError } = argsRef.current;
			const background = rowsRef.current !== undefined;
			try {
				if (params.aiEnabled) {
					let buffer = "";
					await gateway.chat(params, query.value, controller.signal, async (chunk) => {
						buffer += chunk;
						const nodes = await parseChatResponse(buffer);
						if (controller.signal.aborted) return;
						setData({ kind: "chat", nodes });
					});
					if (controller.signal.aborted) return;

					complete();
					if (!buffer.trim()) setError(new Error("chat response was empty"));
					return;
				}

				const rows = await (background
					? gateway.search(params, query.value, controller.signal, { background })
					: gateway.search(params, query.value, controller.signal));
				if (controller.signal.aborted || !rows) return;

				complete();
				if (!background) setError(null);
				if (!deepEqual(rowsRef.current, rows)) {
					rowsRef.current = rows;
					setData({ kind: "search", rows });
					onResults?.(query.value, rows);
				}
			} catch (thrown) {
				if (controller.signal.aborted || isAbortError(thrown) || background) return;
				complete();
				setError(thrown);
				// FetchService already showed the user a modal for a failed request
				if (!(thrown instanceof SearchRequestError)) onError?.(thrown);
			}
		};

		const refresh = async () => {
			refreshPending = true;
			if (running) return;
			running = true;
			try {
				while (refreshPending && !controller.signal.aborted) {
					refreshPending = false;
					await run();
				}
			} finally {
				running = false;
			}
		};

		refreshRef.current = params.aiEnabled ? undefined : refresh;
		if (completedRef.current !== target) void refresh();

		return () => {
			refreshRef.current = undefined;
			controller.abort();
		};
	}, [target, enabled, params, query]);

	return { data, error, reload };
};
