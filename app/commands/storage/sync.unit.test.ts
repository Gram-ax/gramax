import { releasePull, tryAcquirePull } from "@core/AutoPull/PullDebounce";
import MergeConflictCaller from "@ext/git/actions/MergeConflictHandler/model/MergeConflictCaller";
import sync from "./sync";

const version = { toString: () => "version" };
const fallback = { content: "binary conflict", path: "image.png" };
const defaultSyncResult = {
	after: version,
	before: version,
	conflicts: { files: [fallback], paths: ["article.md", "image.png"] },
	isVersionChanged: true,
};

const mount = (state: object, syncCount = { pull: 0, push: 0 }, syncResult = defaultSyncResult, isBare = false) => {
	const repo = {
		events: { emit: jest.fn() },
		getState: jest.fn(async () => state),
		isBare,
		gvc: {
			getCurrentBranchName: jest.fn(async () => "main"),
			getCurrentVersion: jest.fn(async () => "head-oid"),
		},
		mergeRequests: { afterSync: jest.fn(), findBySource: jest.fn(async () => null) },
		storage: {
			fetch: jest.fn(),
			getSourceName: jest.fn(async () => "source"),
			getSyncCount: jest.fn(async () => syncCount),
		},
		sync: jest.fn(async () => syncResult),
	};
	const workspace = {
		getContextlessCatalog: jest.fn(async (_name: string) => ({ name: "catalog", repo })),
		getFileStructure: jest.fn(() => ({})),
	};
	Reflect.set(sync, "_app", {
		logger: { logTrace: jest.fn() },
		rp: { getSourceData: () => ({}) },
		wm: { current: () => workspace },
	});
	return { repo, workspace };
};

test("reports every conflict path after inline article conflicts are removed from fallback files", async () => {
	mount({ inner: { value: "default" } }, { pull: 1, push: 0 });

	const result = await sync.do({ catalogName: "catalog", ctx: {} as never });

	expect(result?.mergeData).toEqual({
		caller: MergeConflictCaller.Sync,
		conflictsPaths: ["article.md", "image.png"],
		mergeFiles: [fallback],
		ok: false,
		reverseMerge: undefined,
	});
});

test("pushes local commits when there is nothing to pull", async () => {
	const { repo } = mount({ inner: { value: "default" } }, { pull: 0, push: 3 });

	await sync.do({ catalogName: "catalog", ctx: {} as never });

	expect(repo.sync).toHaveBeenCalledTimes(1);
});

test("hands back the conflict the repository stopped in instead of reporting a clean sync", async () => {
	const { repo } = mount({
		inner: { data: { conflictFiles: [{ path: "docs/article.md" }], reverseMerge: true }, value: "stashConflict" },
		mergeConflictResolver: { convertToMergeResultContent: async (files: unknown[]) => files },
	});

	await expect(sync.do({ catalogName: "catalog", ctx: {} as never })).resolves.toMatchObject({
		mergeData: {
			caller: MergeConflictCaller.Sync,
			mergeFiles: [{ path: "docs/article.md" }],
			ok: false,
			reverseMerge: true,
		},
	});
	expect(repo.sync).not.toHaveBeenCalled();
});

test("reports a clean sync when nothing is interrupted and there is nothing to carry", async () => {
	mount({ inner: { value: "default" } });

	await expect(sync.do({ catalogName: "catalog", ctx: {} as never })).resolves.toMatchObject({
		mergeData: { ok: true },
	});
});

test("syncs a DocPortal catalog whose current branch is up to date, so its version branches move too", async () => {
	// The sync count compares only the current branch with its upstream; version branches move in repo.sync alone.
	const { repo } = mount({ inner: { value: "default" } }, { pull: 0, push: 0 }, defaultSyncResult, true);

	await sync.do({ catalogName: "catalog", ctx: {} as never });

	expect(repo.sync).toHaveBeenCalledTimes(1);
});

describe("the initial sync fetch and background pulls", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => {
		releasePull("catalog");
		jest.useRealTimers();
	});

	test("waits for a background fetch before fetching the same catalog", async () => {
		const { repo } = mount({ inner: { value: "default" } }, { pull: 0, push: 0 });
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
		const { repo } = mount({ inner: { value: "default" } }, { pull: 0, push: 0 });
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
		const { repo } = mount({ inner: { value: "default" } }, { pull: 0, push: 0 });
		repo.storage.fetch.mockRejectedValueOnce(new Error("fetch failed"));

		await expect(sync.do({ catalogName: "catalog", ctx: {} as never })).rejects.toThrow("fetch failed");
		expect(tryAcquirePull("catalog")).toBe(true);
		releasePull("catalog");
		await expect(sync.do({ catalogName: "catalog", ctx: {} as never })).resolves.toMatchObject({
			mergeData: { ok: true },
		});
	});

	test.each(["removed", "replaced", "reconnected"])(
		"does not sync a version catalog that was %s while waiting for a bare pull",
		async (change) => {
			const { repo, workspace } = mount({ inner: { value: "default" } }, undefined, defaultSyncResult, true);
			const originalStorage = repo.storage;
			workspace.getContextlessCatalog.mockResolvedValueOnce({ name: "catalog:feature", repo });
			expect(tryAcquirePull("catalog")).toBe(true);

			const syncing = sync.do({ catalogName: "catalog:feature", ctx: {} as never });
			await jest.advanceTimersByTimeAsync(0);
			expect(workspace.getContextlessCatalog).toHaveBeenCalledTimes(1);
			expect(repo.storage.getSourceName).not.toHaveBeenCalled();
			expect(repo.sync).not.toHaveBeenCalled();

			const replacement = { ...repo, sync: jest.fn() };
			if (change === "removed") workspace.getContextlessCatalog.mockResolvedValueOnce(undefined);
			if (change === "replaced")
				workspace.getContextlessCatalog.mockResolvedValueOnce({ name: "catalog", repo: replacement });
			if (change === "reconnected") repo.storage = { ...originalStorage, getSourceName: jest.fn() };
			releasePull("catalog");
			await jest.advanceTimersByTimeAsync(100);

			await expect(syncing).resolves.toBeUndefined();
			expect(workspace.getContextlessCatalog).toHaveBeenLastCalledWith("catalog");
			expect(originalStorage.getSourceName).not.toHaveBeenCalled();
			expect(repo.storage.getSourceName).not.toHaveBeenCalled();
			expect(repo.sync).not.toHaveBeenCalled();
			expect(replacement.sync).not.toHaveBeenCalled();
		},
	);
});

// A sync with nothing to pull still finishes what the last one left decided but open.
test("lets the decisions of the last sync be finished before anything is counted", async () => {
	const { repo } = mount({ inner: { value: "default" } }, { pull: 0, push: 0 });

	await sync.do({ catalogName: "catalog", ctx: {} as never });

	expect(repo.events.emit).toHaveBeenCalledWith("before-git-change", { repo, sourceData: {} });
});
