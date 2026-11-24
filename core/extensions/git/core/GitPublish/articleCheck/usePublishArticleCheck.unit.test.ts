import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import { type ErrorCheckConfig, resolveErrorCheckLevels } from "@ext/healthcheck/logic/errorCheckLevels";
import { act, renderHook, waitFor } from "@testing-library/react";
import usePublishArticleCheck, {
	ARTICLE_AUTO_RECHECK_LIMIT,
	ARTICLE_CHECK_TIMEOUT_MS,
	ARTICLE_RECHECK_DELAY_MS,
} from "./usePublishArticleCheck";

const answer = (filePath: string, errorCheck: ErrorCheckConfig = { title: "error" }) => ({
	ok: true,
	status: 200,
	json: async () => ({
		errors: {
			title: [
				{ code: "", message: "", args: { value: "Add", title: "", logicPath: "", editorLink: "", filePath } },
			],
		},
		levels: resolveErrorCheckLevels(errorCheck),
	}),
});
const empty = { ok: true, status: 200, json: async () => ({ errors: {}, levels: resolveErrorCheckLevels({}) }) };
const mockFetcher = jest.fn();

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (name: string) => (name === "Fetcher" ? mockFetcher : undefined),
}));

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {
		getHealthcheckUrl: () =>
			require("@core-ui/ApiServices/Types/Url").default.from({ pathname: "/api/healthcheck" }),
	};
	return { useGetApiUrlCreator: () => () => creator };
});

const deferred = <T>() => {
	let resolve: (value: T) => void;
	const promise = new Promise<T>((r) => {
		resolve = r;
	});
	return { promise, resolve };
};

const saved = () => GitIndexService.events.emitSync("index-changed", { catalogName: "docs", changed: 1 });
const sentPaths = (call: number) => JSON.parse(mockFetcher.mock.calls[call][1] as string).filePaths;

describe("publish article check", () => {
	beforeEach(() => {
		mockFetcher.mockReset();
		jest.useRealTimers();
	});

	test("checks the changed articles when the panel opens and keeps checking until the first answer", async () => {
		mockFetcher.mockImplementation(async () => answer("a.md"));
		const { result } = renderHook(() =>
			usePublishArticleCheck({ isOpen: true, isReady: true, filePaths: ["a.md"] }),
		);
		expect(result.current.state).toBe("checking");
		await waitFor(() => expect(result.current.state).toBe("done"));
		expect(result.current.problems.get("a.md")?.[0].group).toBe("title");
		expect(sentPaths(0)).toEqual(["a.md"]);
	});

	test("does not check before the change list arrives, so an empty list never passes for «no errors»", async () => {
		mockFetcher.mockImplementation(async () => answer("a.md"));
		const { result, rerender } = renderHook((props) => usePublishArticleCheck(props), {
			initialProps: { isOpen: true, isReady: false, filePaths: [] as string[] },
		});
		await act(async () => undefined);
		expect(mockFetcher).not.toHaveBeenCalled();
		expect(result.current.state).toBe("checking");
		rerender({ isOpen: true, isReady: true, filePaths: ["a.md"] });
		await waitFor(() => expect(result.current.state).toBe("done"));
		expect(sentPaths(0)).toEqual(["a.md"]);
		// the list that arrived with readiness is the one just checked: no second check after the pause
		await act(() => new Promise((resolve) => setTimeout(resolve, ARTICLE_RECHECK_DELAY_MS + 200)));
		expect(mockFetcher).toHaveBeenCalledTimes(1);
	});

	test("a very long change list is not re-checked on every save", async () => {
		mockFetcher.mockImplementation(async () => empty);
		const filePaths = Array.from({ length: ARTICLE_AUTO_RECHECK_LIMIT + 1 }, (_, i) => `a${i}.md`);
		const { result } = renderHook(() => usePublishArticleCheck({ isOpen: true, isReady: true, filePaths }));
		await waitFor(() => expect(result.current.state).toBe("done"));
		act(() => saved());
		await act(() => new Promise((resolve) => setTimeout(resolve, ARTICLE_RECHECK_DELAY_MS + 200)));
		expect(mockFetcher).toHaveBeenCalledTimes(1);
	});

	test("every opening starts from «checking» and checks again", async () => {
		mockFetcher.mockImplementation(async () => answer("a.md"));
		const { result, rerender } = renderHook((props) => usePublishArticleCheck(props), {
			initialProps: { isOpen: true, isReady: true, filePaths: ["a.md"] },
		});
		await waitFor(() => expect(result.current.state).toBe("done"));
		rerender({ isOpen: false, isReady: true, filePaths: ["a.md"] });
		expect(result.current.state).toBe("checking");
		expect(result.current.problems.size).toBe(0);
		rerender({ isOpen: true, isReady: true, filePaths: ["a.md"] });
		await waitFor(() => expect(result.current.state).toBe("done"));
		expect(mockFetcher).toHaveBeenCalledTimes(2);
	});

	test("a save checks again after a pause, and a late answer of an older check does not win", async () => {
		const first = deferred<unknown>();
		mockFetcher.mockImplementationOnce(() => first.promise).mockImplementationOnce(async () => answer("new.md"));
		const { result } = renderHook(() =>
			usePublishArticleCheck({ isOpen: true, isReady: true, filePaths: ["a.md"] }),
		);
		act(() => saved());
		await waitFor(() => expect(result.current.problems.has("new.md")).toBe(true), {
			timeout: ARTICLE_RECHECK_DELAY_MS * 4,
		});
		await act(async () => {
			first.resolve(answer("old.md"));
			await first.promise;
		});
		expect(result.current.problems.has("old.md")).toBe(false);
		expect(result.current.problems.has("new.md")).toBe(true);
	});

	test("a check that takes too long ends as not finished and blocks nothing", async () => {
		jest.useFakeTimers();
		mockFetcher.mockImplementation(() => new Promise(() => undefined));
		const { result } = renderHook(() =>
			usePublishArticleCheck({ isOpen: true, isReady: true, filePaths: ["a.md"] }),
		);
		await act(async () => {
			jest.advanceTimersByTime(ARTICLE_CHECK_TIMEOUT_MS);
		});
		await waitFor(() => expect(result.current.state).toBe("failed"));
		expect(result.current.problems.size).toBe(0);
	});

	test("a click checks once more instead of trusting the last answer", async () => {
		mockFetcher.mockImplementationOnce(async () => empty).mockImplementationOnce(async () => answer("a.md"));
		const { result } = renderHook(() =>
			usePublishArticleCheck({ isOpen: true, isReady: true, filePaths: ["a.md"] }),
		);
		await waitFor(() => expect(result.current.state).toBe("done"));
		let problems: ReadonlyMap<string, unknown>;
		await act(async () => {
			problems = await result.current.checkNow();
		});
		expect(problems.has("a.md")).toBe(true);
		expect(mockFetcher).toHaveBeenCalledTimes(2);
	});

	test("each check colours its findings by the levels it answered with, so a level saved in GES shows on the next check", async () => {
		mockFetcher.mockImplementationOnce(async () => answer("a.md", { title: "error" }));
		mockFetcher.mockImplementationOnce(async () => answer("a.md", { title: "warning" }));
		const { result } = renderHook(() =>
			usePublishArticleCheck({ isOpen: true, isReady: true, filePaths: ["a.md"] }),
		);
		await waitFor(() => expect(result.current.problems.get("a.md")?.[0].level).toBe("error"));

		await act(() => result.current.checkNow());
		expect(result.current.problems.get("a.md")?.[0].level).toBe("warning");
	});
});
