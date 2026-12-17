/** biome-ignore-all lint/style/useNamingConvention: the test reaches the service's private fields by their names */
import FetchService from "@core-ui/ApiServices/FetchService";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import GitIndexService from "./GitIndexService";

type Statuses = { path: string; status: FileStatus }[];
type Internals = {
	_apiUrlCreator: { getVersionControlStatuses: () => string };
	_catalogName: string;
	_setIndex: jest.Mock;
	_setOverview: jest.Mock;
	_lastRun: number;
	_timeout: NodeJS.Timeout;
	_updateNow: () => void;
	_onSettledCommand: (ev: { command: string }) => void;
};

const service = GitIndexService as unknown as Internals;

const deferred = () => {
	let resolve: (statuses: Statuses) => void;
	const promise = new Promise<Statuses>((r) => (resolve = r));
	return { promise, resolve: (statuses: Statuses) => resolve(statuses) };
};

const respondWith = (statuses: Promise<Statuses>) =>
	jest.spyOn(FetchService, "fetch").mockResolvedValueOnce({ json: () => statuses } as never);

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("GitIndexService", () => {
	beforeEach(() => {
		jest.restoreAllMocks();
		service._apiUrlCreator = { getVersionControlStatuses: () => "/api/versionControl/statuses" };
		service._catalogName = "catalog";
		service._setIndex = jest.fn();
		service._setOverview = jest.fn();
		service._lastRun = 0;
		clearTimeout(service._timeout);
		service._timeout = undefined;
	});

	it("keeps the statuses of the latest read when an earlier one answers last", async () => {
		const earlier = deferred();
		const later = deferred();
		respondWith(earlier.promise);
		respondWith(later.promise);

		service._updateNow();
		service._updateNow();
		later.resolve([{ path: "catalog/new.md", status: FileStatus.new }]);
		await flush();
		earlier.resolve([{ path: "catalog/old.md", status: FileStatus.modified }]);
		await flush();

		expect(service._setIndex).toHaveBeenCalledTimes(1);
		expect(service._setIndex).toHaveBeenCalledWith(new Map([["catalog/new.md", FileStatus.new]]));
	});

	it("reads at once again once a debounced read has run", async () => {
		jest.useFakeTimers();
		const fetch = jest.spyOn(FetchService, "fetch").mockResolvedValue({ json: async () => [] } as never);

		service._lastRun = Date.now();
		service._onSettledCommand({ command: "article/updateContent" });
		expect(fetch).not.toHaveBeenCalled();
		jest.advanceTimersByTime(600);
		expect(fetch).toHaveBeenCalledTimes(1);

		service._lastRun = 0;
		service._onSettledCommand({ command: "article/updateContent" });
		expect(fetch).toHaveBeenCalledTimes(2);
		jest.useRealTimers();
	});

	it("refreshes statuses after versionControl/branch/mergeInto settles", () => {
		const fetch = jest.spyOn(FetchService, "fetch").mockResolvedValue({ json: async () => [] } as never);

		service._onSettledCommand({ command: "versionControl/branch/mergeInto" });

		expect(fetch).toHaveBeenCalledTimes(1);
	});
});
