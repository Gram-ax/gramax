import "@core/utils/asyncUtils";
import { releasePull, tryAcquirePull } from "@core/AutoPull/PullDebounce";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import getGitError from "@ext/git/core/GitCommands/errors/logic/getGitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import t from "@ext/localization/locale/translate";
import { InvalidSourceData } from "@ext/storage/logic/SourceDataProvider/error/InvalidSourceData";
import getAllSyncCount from "./getAllSyncCount";

// The shape the rust bridges throw: libgit2's text, with the call arguments appended to `message`.
const rustError = (reason: string, subset: number, klass: number, code: number, command = "fetch") =>
	new LibGit2Error(`git (${command}, ${subset}, ${klass}, ${code})`, reason, subset, klass, code, command, {
		repoPath: "/workspace/catalog",
		creds: { authorName: "Jane", authorEmail: "jane@example.com", accessToken: "<redacted>", username: "git" },
		opts: { cancelToken: 0, force: false },
		lock: false,
	});

// What GitCommands.fetch rethrows.
const fetchError = (reason: string, subset: number, klass: number, code: number) =>
	getGitError(
		rustError(reason, subset, klass, code),
		{ repositoryPath: "catalog", remoteUrl: "https://git.example/group/catalog.git" },
		"fetch",
	);

const syncCountOf = async (failures: { fetch?: Error; count?: Error }) => {
	const storage = {
		getSourceName: jest.fn().mockResolvedValue("git.example"),
		fetch: failures.fetch ? jest.fn().mockRejectedValue(failures.fetch) : jest.fn().mockResolvedValue(undefined),
		updateSyncCount: jest.fn(),
		getSyncCount: failures.count
			? jest.fn().mockRejectedValue(failures.count)
			: jest.fn().mockResolvedValue({ pull: 0, push: 0, hasChanges: false }),
	};
	const workspace = { getAllCatalogs: () => new Map([["catalog", { repo: { storage }, behavior: {} }]]) };
	Reflect.set(getAllSyncCount, "_app", {
		wm: { current: () => workspace },
		rp: { getSourceData: () => ({ isInvalid: false }) },
	});

	const counts = await getAllSyncCount.do({ ctx: {} as never, shouldFetch: true });
	return counts.catalog;
};

const errorMessageOf = async (fetchFailure: Error) => (await syncCountOf({ fetch: fetchFailure })).errorMessage;

describe("storage/getAllSyncCount error text", () => {
	test("an unclassified libgit2 error shows libgit2's text without the call arguments", async () => {
		const error = fetchError("remote hung up unexpectedly", 1, 12, 0);
		expect(error).toBeInstanceOf(LibGit2Error);
		expect(error.message).toContain("jane@example.com");

		expect(await errorMessageOf(error)).toBe("remote hung up unexpectedly");
	});

	test("a classified git error shows its message", async () => {
		const error = fetchError("failed to resolve address for git.example", 1, 12, 0);
		expect(error).toBeInstanceOf(GitError);

		const oneLine = (text: string) => text.replace(/\s+/g, " ");
		expect(oneLine(await errorMessageOf(error))).toBe(oneLine(t("git.error.network.message")));
	});

	test("a classified git error written as HTML shows as plain text", async () => {
		const text = await errorMessageOf(fetchError("unexpected http status code: 404", 1, 34, 404));

		expect(text).toContain("catalog");
		expect(text).not.toMatch(/[<>]/);
	});

	test("a branch deleted from the storage is named by its short name, without libgit2's text and arguments", async () => {
		const error = fetchError("reference 'refs/heads/gone' not found", 1, 4, 3);
		expect(error).toBeInstanceOf(GitError);

		const text = await errorMessageOf(error);
		expect(text).toBe(t("git.error.not-found.remote-branch", { what: "gone" }));
		expect(text).toContain("gone");
		expect(text).not.toMatch(/Args|refs\/heads|jane@example.com/);
	});

	test.each([
		["wrapped by the git layer", fetchError("object not found", 3, 9, 3)],
		["as thrown by the bridge", rustError("object not found", 3, 9, 3)],
	])("a failed healthcheck %s shows the broken-repository title", async (_, error) => {
		expect(error instanceof GitError ? error.props.errorCode : (error as LibGit2Error).code).toBe(
			GitErrorCode.HealthcheckFailed,
		);

		expect(await errorMessageOf(error)).toBe(t("git.error.broken.healthcheck.title"));
	});

	test("an error that does not come from git shows the generic text", async () => {
		expect(await errorMessageOf(new TypeError("Cannot read properties of undefined (reading 'x')"))).toBe(
			t("unable-to-get-sync-count"),
		);
	});

	test("a revoked token shows the generic text, not the placeholder of its error", async () => {
		expect(await errorMessageOf(new InvalidSourceData("git.example", new Error("Invalid source data")))).toBe(
			t("unable-to-get-sync-count"),
		);
	});
});

describe("storage/getAllSyncCount errors after the fetch", () => {
	const countGitError = (reason: string, subset: number, klass: number, code: number) =>
		getGitError(rustError(reason, subset, klass, code, "count_changed_files"), { repositoryPath: "catalog" });

	test("a local libgit2 failure of the count keeps the catalog out of the result, as before", async () => {
		const rawCount = rustError("cannot locate local branch 'HEAD'", 1, 4, 3, "count_changed_files");
		const wrappedCount = countGitError("cannot locate local branch 'HEAD'", 1, 4, 3);

		expect(await syncCountOf({ count: rawCount })).toBeUndefined();
		expect(await syncCountOf({ count: wrappedCount })).toBeUndefined();
		// The real storage fetches and counts in one call, so the count's failure comes out of `fetch` too.
		expect(await syncCountOf({ fetch: rawCount })).toBeUndefined();
		expect(await syncCountOf({ fetch: wrappedCount })).toBeUndefined();
	});

	test.each([
		["as thrown by the bridge", rustError("object not found", 3, 9, 3, "count_changed_files")],
		["wrapped by the git layer", countGitError("object not found", 3, 9, 3)],
	])("a failed healthcheck during the count %s shows the broken-repository title", async (_, count) => {
		expect((await syncCountOf({ count })).errorMessage).toBe(t("git.error.broken.healthcheck.title"));
	});

	test.each([
		["as thrown by the bridge", rustError("no merge base found", 1, 22, 3, "count_changed_files")],
		["wrapped by the git layer", countGitError("no merge base found", 1, 22, 3)],
	])("no merge base during the count %s shows the history-mismatch title", async (_, count) => {
		expect((await syncCountOf({ count })).errorMessage).toBe(t("git.error.no-merge-base.title"));
		expect((await syncCountOf({ fetch: count })).errorMessage).toBe(t("git.error.no-merge-base.title"));
	});

	test("any other failure of the count shows the generic text", async () => {
		expect((await syncCountOf({ count: new TypeError("x is undefined") })).errorMessage).toBe(
			t("unable-to-get-sync-count"),
		);
	});
});

describe("storage/getAllSyncCount of a catalog kept out of lists", () => {
	test("marks its count, which the workspace switcher then leaves out", async () => {
		const count = { pull: 1, push: 0, hasChanges: true };
		const storage = {
			getSourceName: jest.fn().mockResolvedValue("git.example"),
			getSyncCount: jest.fn().mockResolvedValue(count),
		};
		const workspace = {
			getAllCatalogs: () =>
				new Map([
					["listed", { repo: { storage }, behavior: {} }],
					["unlisted", { repo: { storage }, behavior: { unlisted: true } }],
				]),
		};
		Reflect.set(getAllSyncCount, "_app", {
			wm: { current: () => workspace },
			rp: { getSourceData: () => ({ isInvalid: false }) },
		});

		expect(await getAllSyncCount.do({ ctx: {} as never })).toEqual({
			listed: count,
			unlisted: { ...count, unlisted: true },
		});
	});
});

describe("storage/getAllSyncCount while a pull or a reload holds a catalog", () => {
	const count = { pull: 2, push: 1, hasChanges: true };

	const catalogStorage = () => {
		const storage = {
			getSourceName: jest.fn().mockResolvedValue("git.example"),
			fetch: jest.fn().mockResolvedValue(undefined),
			updateSyncCount: jest.fn(),
			getSyncCount: jest.fn().mockResolvedValue(count),
		};
		const workspace = { getAllCatalogs: () => new Map([["catalog", { repo: { storage }, behavior: {} }]]) };
		Reflect.set(getAllSyncCount, "_app", {
			wm: { current: () => workspace },
			rp: { getSourceData: () => ({ isInvalid: false }) },
		});
		return storage;
	};

	const countsWithHeldSlot = async (params: { shouldFetch?: boolean; resetSyncCount?: boolean }) => {
		expect(tryAcquirePull("catalog")).toBe(true);
		try {
			return await getAllSyncCount.do({ ctx: {} as never, ...params });
		} finally {
			releasePull("catalog");
		}
	};

	test.each([true, false])(
		"answers with the catalog's last counts, marked held (fetch requested: %s)",
		async (shouldFetch) => {
			catalogStorage();
			await getAllSyncCount.do({ ctx: {} as never });

			const counts = await countsWithHeldSlot({ shouldFetch });

			expect(counts.catalog).toEqual({ ...count, held: true });
		},
	);

	test("reads nothing from the repository of the held catalog", async () => {
		const storage = catalogStorage();
		await getAllSyncCount.do({ ctx: {} as never });

		await countsWithHeldSlot({ shouldFetch: true, resetSyncCount: true });

		expect(storage.getSourceName).toHaveBeenCalledTimes(1);
		expect(storage.getSyncCount).toHaveBeenCalledTimes(1);
		expect(storage.fetch).not.toHaveBeenCalled();
		expect(storage.updateSyncCount).not.toHaveBeenCalled();
	});

	test("answers a held catalog it has not counted yet as held, without reading its repository", async () => {
		const storage = catalogStorage();

		expect(await countsWithHeldSlot({ shouldFetch: true, resetSyncCount: true })).toEqual({
			catalog: { held: true },
		});

		expect(storage.getSourceName).not.toHaveBeenCalled();
		expect(storage.fetch).not.toHaveBeenCalled();
		expect(storage.updateSyncCount).not.toHaveBeenCalled();
		expect(storage.getSyncCount).not.toHaveBeenCalled();
	});
});

describe("storage/getAllSyncCount of a catalog with unpublished changes", () => {
	const local = { pull: 0, push: 0, changed: 2, hasChanges: true };

	const countsOf = async (failure: { invalidSource?: boolean; fetch?: Error }) => {
		const storage = {
			getSourceName: jest.fn().mockResolvedValue("git.example"),
			fetch: failure.fetch ? jest.fn().mockRejectedValue(failure.fetch) : jest.fn().mockResolvedValue(undefined),
			updateSyncCount: jest.fn(),
			getSyncCount: jest.fn().mockResolvedValue(local),
		};
		const workspace = { getAllCatalogs: () => new Map([["catalog", { repo: { storage }, behavior: {} }]]) };
		Reflect.set(getAllSyncCount, "_app", {
			wm: { current: () => workspace },
			rp: { getSourceData: () => ({ isInvalid: !!failure.invalidSource }) },
		});
		return (await getAllSyncCount.do({ ctx: {} as never, shouldFetch: true, resetSyncCount: true })).catalog;
	};

	test.each([
		["is not connected", { invalidSource: true }, t("storage-not-connected")],
		[
			"cannot be reached",
			{ fetch: fetchError("failed to resolve address for git.example", 1, 12, 0) },
			t("git.error.network.message"),
		],
		[
			"refuses the token",
			{ fetch: new InvalidSourceData("git.example", new Error("Invalid source data")) },
			t("unable-to-get-sync-count"),
		],
	])("keeps its local changes next to the error when the storage %s", async (_, failure, errorMessage) => {
		expect(await countsOf(failure)).toEqual({ ...local, errorMessage });
	});

	test("keeps only the error when the local count fails too", async () => {
		const storage = {
			getSourceName: jest.fn().mockResolvedValue("git.example"),
			getSyncCount: jest.fn().mockRejectedValue(new TypeError("x is undefined")),
		};
		const workspace = { getAllCatalogs: () => new Map([["catalog", { repo: { storage }, behavior: {} }]]) };
		Reflect.set(getAllSyncCount, "_app", {
			wm: { current: () => workspace },
			rp: { getSourceData: () => ({ isInvalid: true }) },
		});

		expect((await getAllSyncCount.do({ ctx: {} as never })).catalog).toEqual({
			errorMessage: t("storage-not-connected"),
		});
	});

	test("a count overlapping another one marks the catalog held instead of passing off an older count", async () => {
		let changed = 0;
		let finishSlowCount: () => void = () => undefined;
		const storage = {
			getSourceName: jest.fn().mockResolvedValue("git.example"),
			fetch: jest.fn().mockResolvedValue(undefined),
			updateSyncCount: jest.fn().mockResolvedValue(undefined),
			getSyncCount: jest.fn(async () => ({ pull: 0, push: 0, changed, hasChanges: changed > 0 })),
		};
		const workspace = { getAllCatalogs: () => new Map([["catalog", { repo: { storage }, behavior: {} }]]) };
		Reflect.set(getAllSyncCount, "_app", {
			wm: { current: () => workspace },
			rp: { getSourceData: () => ({ isInvalid: false }) },
		});
		await getAllSyncCount.do({ ctx: {} as never, resetSyncCount: true });

		changed = 1;
		storage.updateSyncCount.mockImplementationOnce(
			() => new Promise<void>((resolve) => (finishSlowCount = resolve)),
		);
		const slow = getAllSyncCount.do({ ctx: {} as never, shouldFetch: true, resetSyncCount: true });
		await new Promise((resolve) => setTimeout(resolve, 0));
		const overlapping = await getAllSyncCount.do({ ctx: {} as never, resetSyncCount: true });
		finishSlowCount();
		await slow;

		expect(overlapping.catalog).toEqual({ pull: 0, push: 0, changed: 0, hasChanges: false, held: true });
	});
});

describe("storage/getAllSyncCount of a catalog kept out of lists, when it cannot count as usual", () => {
	const local = { pull: 0, push: 0, changed: 2, hasChanges: true };

	const unlistedCatalog = (sourceInvalid: boolean) => {
		const storage = {
			getSourceName: jest.fn().mockResolvedValue("git.example"),
			updateSyncCount: jest.fn(),
			getSyncCount: jest.fn().mockResolvedValue(local),
		};
		const workspace = {
			getAllCatalogs: () => new Map([["catalog", { repo: { storage }, behavior: { unlisted: true } }]]),
		};
		Reflect.set(getAllSyncCount, "_app", {
			wm: { current: () => workspace },
			rp: { getSourceData: () => ({ isInvalid: sourceInvalid }) },
		});
	};

	test("stays marked next to its storage error", async () => {
		unlistedCatalog(true);

		expect((await getAllSyncCount.do({ ctx: {} as never })).catalog).toEqual({
			...local,
			errorMessage: t("storage-not-connected"),
			unlisted: true,
		});
	});

	test("stays marked while a pull holds it", async () => {
		unlistedCatalog(false);
		await getAllSyncCount.do({ ctx: {} as never });

		expect(tryAcquirePull("catalog")).toBe(true);
		try {
			expect((await getAllSyncCount.do({ ctx: {} as never })).catalog).toEqual({
				...local,
				unlisted: true,
				held: true,
			});
		} finally {
			releasePull("catalog");
		}
	});
});
