import type {
	RequestCursor,
	RequestData,
} from "@ext/enterprise/components/admin/ui-kit/table/LazyInfinityTable/LazyInfinityTable";

export const MAX_PAGES_PER_LOAD = 10;

interface LoadVisibleRowsArgs<T> {
	fetchPage: (cursor: RequestCursor) => Promise<RequestData<T>>;
	cursor: RequestCursor;
	filter?: (row: T) => boolean;
	target: number;
	isStale: () => boolean;
	maxPages?: number;
}

type VisibleRows<T> = { stale: boolean; rows: T[]; cursor: RequestCursor; hasMore: boolean; scanned: number };

export const loadVisibleRows = async <T>({
	fetchPage,
	cursor,
	filter,
	target,
	isStale,
	maxPages = MAX_PAGES_PER_LOAD,
}: LoadVisibleRowsArgs<T>): Promise<VisibleRows<T>> => {
	const rows: T[] = [];
	let scanned = 0;
	let current = cursor;
	let hasMore = true;
	for (let page = 0; page < maxPages && hasMore; page++) {
		const response = await fetchPage(current);
		if (isStale()) return { stale: true, rows: [], cursor, hasMore: true, scanned: 0 };
		scanned += response.data.length;
		rows.push(...(filter ? response.data.filter(filter) : response.data));
		hasMore = response.has_more && Boolean(response.next_cursor);
		if (response.next_cursor) current = response.next_cursor;
		if (!filter || rows.length >= target) break;
	}
	return { stale: false, rows, cursor: current, hasMore, scanned };
};
