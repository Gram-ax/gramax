/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import tryOpenMergeConflict from "@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeConflict";
import MergeConflictCaller from "@ext/git/actions/MergeConflictHandler/model/MergeConflictCaller";
import { waitFor } from "@testing-library/react";
import SyncService from "./SyncService";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: jest.fn() },
}));

jest.mock("@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeConflict", () => ({
	__esModule: true,
	default: jest.fn(),
}));

jest.mock("@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeResolver", () => ({
	__esModule: true,
	default: jest.fn(),
}));

jest.mock("@components/Article/ArticleUpdater/ArticleUpdaterService", () => ({
	__esModule: true,
	default: { update: jest.fn() },
}));

jest.mock("./runLfsMigrationFlow", () => ({
	__esModule: true,
	default: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

test.each([undefined, true])(
	"opens the post-sync conflict prompt for persisted inline conflicts with overrideResolve=%s",
	async (overrideResolve) => {
		const mergeData = {
			caller: MergeConflictCaller.Sync,
			conflictsPaths: ["article.md"],
			mergeFiles: [],
			ok: false,
		};
		jest.mocked(FetchService.fetch).mockResolvedValue({
			json: async () => ({ after: "after", before: "before", isVersionChanged: true, mergeData }),
			ok: true,
		} as never);
		const apiUrlCreator = { getStorageSyncUrl: () => "/sync" } as unknown as ApiUrlCreator;

		await SyncService.sync(apiUrlCreator, overrideResolve);

		expect(tryOpenMergeConflict).toHaveBeenCalledWith(expect.objectContaining({ mergeData }));
	},
);

describe("what a sync reports to those who listen", () => {
	const apiUrlCreator = { getStorageSyncUrl: () => "/sync" } as unknown as ApiUrlCreator;
	const pulled = () =>
		jest.mocked(FetchService.fetch).mockResolvedValue({
			json: async () => ({ after: "after", before: "before", isVersionChanged: true, mergeData: { ok: true } }),
			ok: true,
		} as never);

	/** Names of the events of one sync, in the order they came. */
	const recordEvents = () => {
		const events: string[] = [];
		const tokens = (["start", "finish", "error"] as const).map((name) =>
			SyncService.events.on(name, () => {
				events.push(name);
			}),
		);
		return { events, stop: () => tokens.forEach((token) => SyncService.events.off(token)) };
	};

	it("finishes only once the open page has been read again with what the sync brought", async () => {
		pulled();
		let finishRead: () => void;
		(globalThis as unknown as { refreshPage: unknown }).refreshPage = jest.fn(
			() =>
				new Promise<void>((resolve) => {
					finishRead = resolve;
				}),
		);
		const record = recordEvents();
		const sync = SyncService.sync(apiUrlCreator);

		await waitFor(() => expect(refreshPage).toHaveBeenCalled());
		expect(record.events).toEqual(["start"]);

		finishRead();
		await sync;
		expect(record.events).toEqual(["start", "finish"]);
		record.stop();
	});

	it("reports a sync the repository refused", async () => {
		jest.mocked(FetchService.fetch).mockResolvedValue({ error: new DefaultError("no access"), ok: false } as never);
		const record = recordEvents();

		await SyncService.sync(apiUrlCreator);

		expect(record.events).toEqual(["start", "error"]);
		record.stop();
	});

	it("reports a request that throws, so whoever took the start is let go", async () => {
		jest.mocked(FetchService.fetch).mockResolvedValue({
			json: () => Promise.reject(new Error("not json")),
			ok: true,
		} as never);
		const record = recordEvents();

		await SyncService.sync(apiUrlCreator);

		expect(record.events).toEqual(["start", "error"]);
		record.stop();
	});
});
