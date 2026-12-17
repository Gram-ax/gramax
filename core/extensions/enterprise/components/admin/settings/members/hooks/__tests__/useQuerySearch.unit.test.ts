import { act, renderHook } from "@testing-library/react";
import { useQuerySearch } from "../useQuerySearch";

describe("useQuerySearch", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	const settle = async () => {
		await act(async () => {
			jest.advanceTimersByTime(300);
		});
	};

	it("keeps what it found when the parent passes a new search function for the same query", async () => {
		const search = jest.fn(async (query: string) => [`${query}@example.com`]);
		const { result, rerender } = renderHook(
			(props: { searchFn: typeof search }) =>
				useQuerySearch({ enabled: true, query: "anna", searchFn: props.searchFn }),
			{ initialProps: { searchFn: search } },
		);
		await settle();
		expect(result.current.data).toEqual(["anna@example.com"]);

		rerender({ searchFn: jest.fn(async (query: string) => search(query)) });
		expect(result.current.data).toEqual(["anna@example.com"]);
		await settle();

		expect(search).toHaveBeenCalledTimes(1);
		expect(result.current.data).toEqual(["anna@example.com"]);
	});

	it("searches again when the query changes", async () => {
		const search = jest.fn(async (query: string) => [`${query}@example.com`]);
		const { result, rerender } = renderHook(
			(props: { query: string }) => useQuerySearch({ enabled: true, query: props.query, searchFn: search }),
			{ initialProps: { query: "anna" } },
		);
		await settle();

		rerender({ query: "boris" });
		await settle();

		expect(search).toHaveBeenLastCalledWith("boris");
		expect(result.current.data).toEqual(["boris@example.com"]);
	});
});
