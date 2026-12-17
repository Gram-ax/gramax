import type {
	RequestCursor,
	RequestData,
} from "@ext/enterprise/components/admin/ui-kit/table/LazyInfinityTable/LazyInfinityTable";
import { loadVisibleRows, MAX_PAGES_PER_LOAD } from "./loadVisibleRows";

const cursorOf = (page: number): RequestCursor => ({ id: String(page), created_at: "2026-10-01" });

const pagedSource = (pages: number[][], lastHasMore = false) => {
	const fetchPage = jest.fn(async (cursor: RequestCursor): Promise<RequestData<number>> => {
		const index = cursor ? Number(cursor.id) : 0;
		const isLast = index === pages.length - 1;
		return { data: pages[index], has_more: isLast ? lastHasMore : true, next_cursor: cursorOf(index + 1) };
	});
	return fetchPage;
};

const base = { cursor: null as RequestCursor, isStale: () => false };

describe("loadVisibleRows", () => {
	it("keeps fetching pages until the visible target is reached", async () => {
		const fetchPage = pagedSource([[1], [2], [3, 4], [5]]);
		const result = await loadVisibleRows({ ...base, fetchPage, filter: () => true, target: 3 });

		expect(result.rows).toEqual([1, 2, 3, 4]);
		expect(fetchPage).toHaveBeenCalledTimes(3);
		expect(result).toMatchObject({ hasMore: true, stale: false, cursor: cursorOf(3) });
	});

	it("stops when the source has no more pages", async () => {
		const fetchPage = pagedSource([[1], [2]]);
		const result = await loadVisibleRows({ ...base, fetchPage, filter: (n) => n > 5, target: 3 });

		expect(result.rows).toEqual([]);
		expect(result.hasMore).toBe(false);
		expect(fetchPage).toHaveBeenCalledTimes(2);
	});

	it("stops when the response has no cursor", async () => {
		const fetchPage = jest.fn(async () => ({ data: [1], has_more: true, next_cursor: null as RequestCursor }));
		const result = await loadVisibleRows({ ...base, fetchPage, filter: () => false, target: 3 });

		expect(fetchPage).toHaveBeenCalledTimes(1);
		expect(result.hasMore).toBe(false);
	});

	it("stops at the page cap and keeps has_more so scrolling continues", async () => {
		const fetchPage = pagedSource(
			Array.from({ length: 50 }, (_, i) => [i]),
			true,
		);
		const result = await loadVisibleRows({ ...base, fetchPage, filter: () => false, target: 3 });

		expect(fetchPage).toHaveBeenCalledTimes(MAX_PAGES_PER_LOAD);
		expect(result).toMatchObject({ rows: [], hasMore: true, cursor: cursorOf(MAX_PAGES_PER_LOAD) });
	});

	it("takes a single page without a filter", async () => {
		const fetchPage = pagedSource([[1], [2]]);
		const result = await loadVisibleRows({ ...base, fetchPage, target: 3 });

		expect(result.rows).toEqual([1]);
		expect(fetchPage).toHaveBeenCalledTimes(1);
	});

	it("returns a stale result without rows or a moved cursor when the scope changed mid-loop", async () => {
		let generation = 0;
		const fetchPage = jest.fn(async (cursor: RequestCursor) => {
			generation += 1;
			return { data: [1], has_more: true, next_cursor: cursorOf(Number(cursor?.id ?? 0) + 1) };
		});
		const result = await loadVisibleRows({
			...base,
			fetchPage,
			filter: () => false,
			target: 3,
			isStale: () => generation > 1,
		});

		expect(result).toEqual({ stale: true, rows: [], cursor: null, hasMore: true, scanned: 0 });
		expect(fetchPage).toHaveBeenCalledTimes(2);
	});
});
