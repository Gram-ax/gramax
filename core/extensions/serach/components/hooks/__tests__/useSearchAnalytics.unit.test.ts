import {
	buildSearchResultsPayload,
	type EmitSearchEvent,
	type ReportedSearch,
	type UseSearchAnalyticsArgs,
	useSearchAnalytics,
} from "@ext/serach/components/hooks/useSearchAnalytics";
import SearchQuery from "@ext/serach/components/SearchQueryContext";
import { act, renderHook } from "@testing-library/react";
import type { ReactElement } from "react";
import { makeArticleResult, makeCatalogResult, makeRows } from "../../model/__tests__/fixtures";

const rows = makeRows([makeArticleResult("docs/a.md")]);

const render = (open = true) => {
	const emit = jest.fn(async () => {}) as unknown as jest.Mock;
	const result = renderHook((args: UseSearchAnalyticsArgs) => useSearchAnalytics(args), {
		initialProps: { open, emit: emit as unknown as EmitSearchEvent },
	});
	return { ...result, emit };
};

const startPayload = (emit: jest.Mock) => emit.mock.calls.find(([event]) => event === "search:start")?.[1];

const succeedStart = (emit: jest.Mock, analyticsId: number) => startPayload(emit).onSuccess(analyticsId);

describe("useSearchAnalytics", () => {
	describe("session", () => {
		it("attaches a generated session id to the search", () => {
			const { result, emit } = render();

			act(() => result.current.onResults("query", rows, "docs"));

			expect(emit).toHaveBeenCalledWith("search:start", {
				query: "query",
				searchSessionId: expect.any(String),
				catalogName: "docs",
				onSuccess: expect.any(Function),
			});
		});

		it("attaches the user email to the search when provided", () => {
			const emit = jest.fn(async () => {}) as unknown as jest.Mock;
			const { result } = renderHook((args: UseSearchAnalyticsArgs) => useSearchAnalytics(args), {
				initialProps: { open: true, emit: emit as unknown as EmitSearchEvent, userEmail: "user@example.com" },
			});

			act(() => result.current.onResults("query", rows));

			expect(startPayload(emit).userEmail).toBe("user@example.com");
		});

		it("uses a new session id for each open", () => {
			const { result, rerender, emit } = render();
			act(() => result.current.onResults("query", rows));
			const first = startPayload(emit).searchSessionId;

			rerender({ open: false, emit: emit as unknown as EmitSearchEvent });
			rerender({ open: true, emit: emit as unknown as EmitSearchEvent });
			emit.mockClear();
			act(() => result.current.onResults("query 2", rows));

			expect(startPayload(emit).searchSessionId).not.toBe(first);
		});

		it("reports nothing while closed", () => {
			const { result, emit } = render(false);

			act(() => result.current.onResults("query", rows));

			expect(emit).not.toHaveBeenCalled();
		});

		it("reports nothing for an empty query", () => {
			const { result, emit } = render();

			act(() => result.current.onResults("", rows));

			expect(emit).not.toHaveBeenCalled();
		});
	});

	describe("dialog remounted with the restored query", () => {
		const lastReported = () => ({ current: null as ReportedSearch | null });
		// A new object on every call, as a remounted dialog builds its params anew
		const searchParams = (scope: string) => ({
			catalogName: "docs",
			scope,
			propertyFilter: { op: "and", items: [] },
		});

		const mount = (shared: ReturnType<typeof lastReported>, emit: jest.Mock) =>
			renderHook((args: UseSearchAnalyticsArgs) => useSearchAnalytics(args), {
				initialProps: { open: true, lastReported: shared, emit: emit as unknown as EmitSearchEvent },
			});

		const searchThenRemount = () => {
			const shared = lastReported();
			const emit = jest.fn(async () => {}) as unknown as jest.Mock;
			const first = mount(shared, emit);
			act(() => first.result.current.onResults("query", rows, "docs", searchParams("catalog")));
			act(() => succeedStart(emit, 42));
			const searchSessionId = startPayload(emit).searchSessionId;
			first.unmount();
			emit.mockClear();
			return { ...mount(shared, emit), emit, shared, searchSessionId };
		};

		it("does not report the restored search again", () => {
			const { result, emit } = searchThenRemount();

			act(() => result.current.onResults("query", rows, "docs", searchParams("catalog")));

			expect(emit).not.toHaveBeenCalled();
		});

		it("reports the same query searched with other params", () => {
			const { result, emit } = searchThenRemount();
			act(() => result.current.onResults("query", rows, "docs", searchParams("catalog")));

			act(() => result.current.onResults("query", rows, "docs", searchParams("article")));

			expect(startPayload(emit).query).toBe("query");
		});

		it("attributes a click to the restored search", () => {
			const { result, emit } = searchThenRemount();
			act(() => result.current.onResults("query", rows, "docs", searchParams("catalog")));

			act(() => result.current.onLinkClick("docs/a.md"));

			expect(emit).toHaveBeenCalledWith("search:click", { searchAnalyticsId: 42, articleUrl: "docs/a.md" });
		});

		it("does not attribute a second click to an already clicked search", () => {
			const shared = lastReported();
			const emit = jest.fn(async () => {}) as unknown as jest.Mock;
			const first = mount(shared, emit);
			act(() => first.result.current.onResults("query", rows, "docs", searchParams("catalog")));
			act(() => succeedStart(emit, 42));
			act(() => first.result.current.onLinkClick("docs/a.md"));
			first.unmount();
			emit.mockClear();
			const { result } = mount(shared, emit);
			act(() => result.current.onResults("query", rows, "docs", searchParams("catalog")));

			act(() => result.current.onLinkClick("docs/a.md"));

			expect(emit).not.toHaveBeenCalled();
		});

		it("keeps the session of the restored search for the searches that follow", () => {
			const { result, emit, searchSessionId } = searchThenRemount();
			act(() => result.current.onResults("query", rows, "docs", searchParams("catalog")));

			act(() => result.current.onResults("query 2", rows, "docs", searchParams("catalog")));

			expect(startPayload(emit).searchSessionId).toBe(searchSessionId);
		});

		it("reports the restored query once it is typed anew", () => {
			const { result, emit, shared } = searchThenRemount();
			// SearchQueryContext forgets the reported search whenever the query text changes
			shared.current = null;

			act(() => result.current.onResults("query", rows, "docs", searchParams("catalog")));

			expect(startPayload(emit).query).toBe("query");
		});
	});

	describe("SearchQueryContext", () => {
		it("forgets the reported search once the query changes", () => {
			const { result } = renderHook(() => SearchQuery.value, {
				wrapper: ({ children }: { children: ReactElement }) => SearchQuery.Init({ children }),
			});
			result.current.lastReportedSearch.current = {
				query: "q",
				params: {},
				searchSessionId: "s",
				searchAnalyticsId: 42,
			};

			act(() => result.current.setQuery("query"));

			expect(result.current.lastReportedSearch.current).toBeNull();
		});
	});

	describe("results", () => {
		it("emits the ranked result payload once the search is registered", () => {
			const { result, emit } = render();
			act(() => result.current.onResults("query", rows));

			act(() => succeedStart(emit, 42));

			expect(emit).toHaveBeenCalledWith("search:results", {
				searchAnalyticsId: 42,
				results: [
					{
						url: "docs/a.md",
						title: "docs/a.md",
						catalog: "Docs",
						catalogId: "docs",
						type: "article",
						position: 1,
						isRecommended: false,
					},
				],
			});
		});
	});

	describe("clicks", () => {
		it("reports a click against the registered search", () => {
			const { result, emit } = render();
			act(() => result.current.onResults("query", rows));
			act(() => succeedStart(emit, 42));
			emit.mockClear();

			act(() => result.current.onLinkClick("docs/a.md"));

			expect(emit).toHaveBeenCalledWith("search:click", { searchAnalyticsId: 42, articleUrl: "docs/a.md" });
		});

		it("reports only the first click of a search", () => {
			const { result, emit } = render();
			act(() => result.current.onResults("query", rows));
			act(() => succeedStart(emit, 42));
			act(() => result.current.onLinkClick("docs/a.md"));
			emit.mockClear();

			act(() => result.current.onLinkClick("docs/b.md"));

			expect(emit).not.toHaveBeenCalled();
		});

		it("reports nothing when no search was registered", () => {
			const { result, emit } = render();

			act(() => result.current.onLinkClick("docs/a.md"));

			expect(emit).not.toHaveBeenCalled();
		});

		it("forgets the registered search once the dialog closes", () => {
			const { result, rerender, emit } = render();
			act(() => result.current.onResults("query", rows));
			act(() => succeedStart(emit, 42));

			rerender({ open: false, emit: emit as unknown as EmitSearchEvent });
			emit.mockClear();
			act(() => result.current.onLinkClick("docs/a.md"));

			expect(emit).not.toHaveBeenCalled();
		});
	});
});

describe("buildSearchResultsPayload", () => {
	it("numbers results from one and keeps catalog rows free of article-only fields", () => {
		const rows = makeRows([makeCatalogResult("docs"), makeArticleResult("docs/a.md")]);

		expect(buildSearchResultsPayload(rows)).toEqual([
			{
				url: "/docs",
				title: "docs",
				catalog: undefined,
				catalogId: undefined,
				type: "catalog",
				position: 1,
				isRecommended: false,
			},
			{
				url: "docs/a.md",
				title: "docs/a.md",
				catalog: "Docs",
				catalogId: "docs",
				type: "article",
				position: 2,
				isRecommended: false,
			},
		]);
	});

	it("joins a highlighted title back into plain text", () => {
		const result = makeArticleResult("docs/a.md");
		result.title = [
			{ type: "text", text: "Get " },
			{ type: "highlight", text: "started" },
		];

		expect(buildSearchResultsPayload(makeRows([result]))[0].title).toBe("Get started");
	});

	it("carries the recommended flag", () => {
		const result = makeArticleResult("docs/a.md");
		result.isRecommended = true;

		expect(buildSearchResultsPayload(makeRows([result]))[0].isRecommended).toBe(true);
	});

	it("returns nothing for no rows", () => {
		expect(buildSearchResultsPayload([])).toEqual([]);
	});
});
