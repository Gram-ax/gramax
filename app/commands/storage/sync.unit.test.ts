import { releasePull, tryAcquirePull } from "@core/AutoPull/PullDebounce";
import sync from "./sync";

const version = { toString: () => "version" };

const mountSync = (syncCount: { pull: number; push: number }) => {
	const storage = {
		fetch: jest.fn(),
		getSourceName: jest.fn().mockResolvedValue("origin"),
		getSyncCount: jest.fn().mockResolvedValue(syncCount),
	};
	const repo = {
		getState: jest.fn().mockResolvedValue({ inner: { value: "default" } }),
		gvc: {
			getCurrentBranchName: jest.fn().mockResolvedValue("main"),
			getCurrentVersion: jest.fn().mockResolvedValue(version),
		},
		mergeRequests: {
			afterSync: jest.fn(),
			findBySource: jest.fn().mockResolvedValue(null),
		},
		storage,
		sync: jest.fn().mockResolvedValue({
			after: version,
			before: version,
			isVersionChanged: true,
			mergeData: [],
		}),
	};
	const workspace = { getContextlessCatalog: jest.fn().mockResolvedValue({ name: "catalog", repo }) };
	Reflect.set(sync, "_app", {
		logger: { logTrace: jest.fn() },
		rp: { getSourceData: jest.fn().mockReturnValue({}) },
		wm: { current: () => workspace },
	});

	return repo;
};

test("pushes local commits when there is nothing to pull", async () => {
	const repo = mountSync({ pull: 0, push: 3 });

	await sync.do({ catalogName: "catalog", ctx: {} as never });

	expect(repo.sync).toHaveBeenCalledTimes(1);
});

test("skips the full sync when there is nothing to pull or push", async () => {
	const repo = mountSync({ pull: 0, push: 0 });

	const result = await sync.do({ catalogName: "catalog", ctx: {} as never });

	expect(repo.sync).not.toHaveBeenCalled();
	expect(result).toEqual({ mergeData: { ok: true }, isVersionChanged: false, before: "version", after: "version" });
});

describe("the initial sync fetch and background pulls", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => {
		releasePull("catalog");
		jest.useRealTimers();
	});

	test("waits for a background fetch before fetching the same catalog", async () => {
		const repo = mountSync({ pull: 0, push: 0 });
		expect(tryAcquirePull("catalog")).toBe(true);

		const syncing = sync.do({ catalogName: "catalog", ctx: {} as never });
		await jest.advanceTimersByTimeAsync(200);
		expect(repo.storage.fetch).not.toHaveBeenCalled();

		releasePull("catalog");
		await jest.advanceTimersByTimeAsync(100);
		await expect(syncing).resolves.toMatchObject({ mergeData: { ok: true } });
		expect(repo.storage.fetch).toHaveBeenCalledTimes(1);
	});

	test("keeps background pulls out until its fetch finishes", async () => {
		const repo = mountSync({ pull: 0, push: 0 });
		let finishFetch: () => void;
		repo.storage.fetch.mockImplementation(() => new Promise<void>((resolve) => (finishFetch = resolve)));

		const syncing = sync.do({ catalogName: "catalog", ctx: {} as never });
		await jest.advanceTimersByTimeAsync(0);
		expect(tryAcquirePull("catalog")).toBe(false);

		finishFetch();
		await expect(syncing).resolves.toMatchObject({ mergeData: { ok: true } });
		expect(tryAcquirePull("catalog")).toBe(true);
	});

	test("releases the catalog when its fetch fails", async () => {
		const repo = mountSync({ pull: 0, push: 0 });
		repo.storage.fetch.mockRejectedValueOnce(new Error("fetch failed"));

		await expect(sync.do({ catalogName: "catalog", ctx: {} as never })).rejects.toThrow("fetch failed");
		expect(tryAcquirePull("catalog")).toBe(true);
		releasePull("catalog");
		await expect(sync.do({ catalogName: "catalog", ctx: {} as never })).resolves.toMatchObject({
			mergeData: { ok: true },
		});
	});
});
