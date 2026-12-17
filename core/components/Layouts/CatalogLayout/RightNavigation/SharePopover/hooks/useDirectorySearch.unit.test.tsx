import { act, renderHook, waitFor } from "@testing-library/react";
import { useDirectorySearch } from "./useDirectorySearch";

describe("useDirectorySearch", () => {
	it("preserves successful results and reports failed searches", async () => {
		const search = jest.fn((term: string) =>
			term === "bad"
				? Promise.reject(new Error("unavailable"))
				: Promise.resolve([{ email: "user@example.com", name: "User" }]),
		);
		const { result } = renderHook(() => useDirectorySearch("good,bad", search));
		await waitFor(() => expect(result.current.error).toBe(true));
		expect(result.current.results).toEqual([{ email: "user@example.com", name: "User" }]);
	});

	it("is pending until the current query is answered, and only with a search and a query", async () => {
		const search = jest.fn((term: string) => Promise.resolve([{ email: `${term}@example.com`, name: term }]));
		const { result, rerender } = renderHook(({ query }) => useDirectorySearch(query, search), {
			initialProps: { query: "first" },
		});
		expect(result.current.isPending).toBe(true);
		await waitFor(() => expect(result.current.isPending).toBe(false));
		expect(result.current.results[0].email).toBe("first@example.com");

		rerender({ query: "second" });
		expect(result.current.isPending).toBe(true);
		expect(result.current.results).toEqual([]);
		await waitFor(() => expect(result.current.results[0]?.email).toBe("second@example.com"));

		rerender({ query: " " });
		expect(result.current.isPending).toBe(false);
		expect(renderHook(() => useDirectorySearch("first")).result.current.isPending).toBe(false);
	});

	it("ignores an outdated response and clears errors when the query changes", async () => {
		let rejectOld: (reason: Error) => void;
		const search = jest.fn((term: string) =>
			term === "old"
				? new Promise<Array<{ email: string; name: string }>>((_, reject) => {
						rejectOld = reject;
					})
				: Promise.resolve([{ email: "new@example.com", name: "New" }]),
		);
		const { result, rerender } = renderHook(({ query }) => useDirectorySearch(query, search), {
			initialProps: { query: "old" },
		});
		await waitFor(() => expect(search).toHaveBeenCalledWith("old"));
		rerender({ query: "new" });
		await waitFor(() => expect(result.current.results[0]?.email).toBe("new@example.com"));
		await act(async () => rejectOld(new Error("late failure")));
		expect(result.current.error).toBe(false);
		expect(result.current.results[0].email).toBe("new@example.com");
		rerender({ query: "" });
		expect(result.current.results).toEqual([]);
	});
});
