import FetchService from "@core-ui/ApiServices/FetchService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { emitApiEvent } from "@core-ui/hooks/useApi";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { render } from "@testing-library/react";
import GitIndexService from "./GitIndexService";

jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => ({ isDocportal: false, isStatic: false, isStaticCli: false }),
}));
jest.mock("@ext/git/actions/Revisions/logic/hooks/useIsRevision", () => ({ useIsRevision: () => false }));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => ({ getVersionControlStatuses: () => ({ pathname: "/statuses", query: {} }) }),
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (select: (state: { data: { name: string } }) => unknown) =>
		select({ data: { name: "catalog" } }),
}));

const onSettledCommand = Reflect.get(GitIndexService, "_onSettledCommand") as (event: { command: string }) => void;
describe("GitIndexService refresh", () => {
	const getVersionControlStatuses = jest.fn().mockReturnValue({ pathname: "/statuses", query: {} });

	beforeEach(() => {
		jest.useFakeTimers();
		jest.setSystemTime(new Date("2026-09-19T12:00:00Z"));
		Reflect.set(GitIndexService, "_apiUrlCreator", { getVersionControlStatuses });
		Reflect.set(GitIndexService, "_lastRun", Date.now());
		Reflect.set(GitIndexService, "_timeout", undefined);
		jest.spyOn(FetchService, "fetch").mockResolvedValue({ json: jest.fn().mockResolvedValue([]) } as never);
	});

	afterEach(() => {
		jest.clearAllTimers();
		jest.useRealTimers();
		jest.restoreAllMocks();
		getVersionControlStatuses.mockClear();
	});

	it("coalesces article saves into one refresh", async () => {
		onSettledCommand({ command: "article/updateContent" });
		onSettledCommand({ command: "article/updateContent" });
		onSettledCommand({ command: "article/updateContent" });

		await jest.advanceTimersByTimeAsync(600);

		expect(getVersionControlStatuses).toHaveBeenCalledTimes(1);
		expect(getVersionControlStatuses).toHaveBeenCalledWith();
	});

	it("coalesces article and repository events into one refresh", async () => {
		onSettledCommand({ command: "article/updateContent" });
		onSettledCommand({ command: "storage/sync" });

		await jest.advanceTimersByTimeAsync(600);

		expect(getVersionControlStatuses).toHaveBeenCalledWith();
	});

	it("ignores commands that cannot affect git status", async () => {
		onSettledCommand({ command: "search/query" });

		await jest.advanceTimersByTimeAsync(600);

		expect(getVersionControlStatuses).not.toHaveBeenCalled();
	});

	it("refreshes when an article update has no path", async () => {
		onSettledCommand({ command: "article/updateContent" });

		await jest.advanceTimersByTimeAsync(600);

		expect(getVersionControlStatuses).toHaveBeenCalledWith();
	});
});

describe("GitIndexService subscription", () => {
	beforeEach(() => {
		jest.useFakeTimers();
		jest.spyOn(PageDataContextService, "value", "get").mockReturnValue({
			conf: { isReadOnly: false },
			isArticle: true,
		} as never);
	});

	afterEach(() => {
		jest.clearAllTimers();
		jest.useRealTimers();
		jest.restoreAllMocks();
	});

	it("reads the index again after a command that failed or was cancelled, which reports no result", async () => {
		const fetch = jest.spyOn(FetchService, "fetch").mockResolvedValue({ json: async () => [] } as never);
		render(
			<GitIndexService.Provider>
				<div />
			</GitIndexService.Provider>,
		);
		await jest.advanceTimersByTimeAsync(600);
		fetch.mockClear();

		emitApiEvent("on-settled-command", { command: "storage/publish" });
		await jest.advanceTimersByTimeAsync(600);

		expect(fetch).toHaveBeenCalledTimes(1);
	});
});

describe("GitIndexService change count", () => {
	const getVersionControlStatuses = jest.fn().mockReturnValue({ pathname: "/statuses", query: {} });
	const reported: { catalogName: string; changed: number }[] = [];
	let token: ReturnType<typeof GitIndexService.events.on>;

	const answerWith = (statuses: { path: string; status: FileStatus }[]) => {
		let answer: () => void = () => undefined;
		jest.spyOn(FetchService, "fetch").mockReturnValue(
			new Promise((resolve) => {
				answer = () => resolve({ json: jest.fn().mockResolvedValue(statuses) } as never);
			}) as never,
		);
		return () => answer();
	};

	beforeEach(() => {
		jest.useFakeTimers();
		reported.length = 0;
		Reflect.set(GitIndexService, "_apiUrlCreator", { getVersionControlStatuses });
		Reflect.set(GitIndexService, "_lastRun", 0);
		Reflect.set(GitIndexService, "_timeout", undefined);
		token = GitIndexService.events.on("index-changed", (payload) => void reported.push(payload));
	});

	afterEach(() => {
		GitIndexService.events.off(token);
		jest.clearAllTimers();
		jest.useRealTimers();
		jest.restoreAllMocks();
	});

	it("reports the statuses to the catalog they were asked for", async () => {
		const answer = answerWith([{ path: "first/a.md", status: FileStatus.modified }]);
		Reflect.set(GitIndexService, "_catalogName", "first");
		onSettledCommand({ command: "init" });

		Reflect.set(GitIndexService, "_catalogName", "second");
		answer();
		await jest.advanceTimersByTimeAsync(0);

		expect(reported).toEqual([{ catalogName: "first", changed: 1 }]);
	});

	it("counts a file in conflict as a change", async () => {
		const answer = answerWith([{ path: "catalog/a.md", status: FileStatus.conflict }]);
		Reflect.set(GitIndexService, "_catalogName", "catalog");
		onSettledCommand({ command: "init" });

		answer();
		await jest.advanceTimersByTimeAsync(0);

		expect(reported).toEqual([{ catalogName: "catalog", changed: 1 }]);
	});

	it("does not paint the statuses of a catalog left meanwhile onto the one now open", async () => {
		const setIndex = jest.fn();
		Reflect.set(GitIndexService, "_setIndex", setIndex);
		const answer = answerWith([{ path: "first/a.md", status: FileStatus.modified }]);
		Reflect.set(GitIndexService, "_catalogName", "first");
		onSettledCommand({ command: "init" });

		Reflect.set(GitIndexService, "_catalogName", "second");
		answer();
		await jest.advanceTimersByTimeAsync(0);

		expect(setIndex).not.toHaveBeenCalled();
	});

	it("reports nothing for a revision, whose statuses are the files of its commit", async () => {
		getVersionControlStatuses.mockReturnValueOnce({ pathname: "/statuses", query: { commitOid: "abc123" } });
		const answer = answerWith([{ path: "catalog/a.md", status: FileStatus.modified }]);
		Reflect.set(GitIndexService, "_catalogName", "catalog:commit-abc123");
		onSettledCommand({ command: "init" });

		answer();
		await jest.advanceTimersByTimeAsync(0);

		expect(reported).toEqual([]);
	});

	it("refreshes at once for a command that comes after a debounced refresh has run", async () => {
		answerWith([]);
		Reflect.set(GitIndexService, "_catalogName", "catalog");
		Reflect.set(GitIndexService, "_lastRun", Date.now());
		onSettledCommand({ command: "article/updateContent" });
		await jest.advanceTimersByTimeAsync(600);
		const fetch = jest.mocked(FetchService.fetch);
		expect(fetch).toHaveBeenCalledTimes(1);

		await jest.advanceTimersByTimeAsync(1000);
		onSettledCommand({ command: "article/updateContent" });

		expect(fetch).toHaveBeenCalledTimes(2);
	});
});
