import type { PaginatedItemsResponse } from "@ext/enterprise/components/admin/settings/metrics/components/filters/hooks/useInfiniteSelectList";
import type {
	GetSearchMetricsCatalogs,
	SearchMetricsCatalogsResponse,
} from "@ext/enterprise/components/admin/settings/metrics/types";
import { useCallback, useRef, useState } from "react";

const withLabels = (labels: ReadonlyMap<string, string>, response: SearchMetricsCatalogsResponse) => {
	const next = new Map(labels);
	for (const name of response.catalogs) next.set(name, response.titles?.[name] ?? name);
	return next;
};

export const useSearchMetricsCatalogLabels = (getCatalogs: GetSearchMetricsCatalogs) => {
	const [labels, setLabels] = useState<ReadonlyMap<string, string>>(new Map());
	const requestedNamesRef = useRef(new Set<string>());

	const loadCatalogs = useCallback(
		async (...args: Parameters<GetSearchMetricsCatalogs>) => {
			const response = await getCatalogs(...args);
			if (response) setLabels((prev) => withLabels(prev, response));
			return response;
		},
		[getCatalogs],
	);

	const fetchCatalogs = useCallback(
		async (search?: string, limit?: number, cursor?: number): Promise<PaginatedItemsResponse | null> => {
			const response = await loadCatalogs(search, limit, cursor);
			return response
				? { items: response.catalogs, hasMore: response.hasMore, nextCursor: response.nextCursor }
				: null;
		},
		[loadCatalogs],
	);

	const loadLabels = useCallback(
		(names: string[]) => {
			const unknown = names.filter((name) => !labels.has(name) && !requestedNamesRef.current.has(name));
			if (!unknown.length) return;
			for (const name of unknown) requestedNamesRef.current.add(name);
			void loadCatalogs(undefined, unknown.length, undefined, unknown);
		},
		[labels, loadCatalogs],
	);

	const getLabel = useCallback((name: string) => labels.get(name) ?? name, [labels]);

	return { fetchCatalogs, loadLabels, getLabel };
};
