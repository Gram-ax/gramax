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
	const workspace = { getAllCatalogs: () => new Map([["catalog", { repo: { storage } }]]) };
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

	test("a classified git error that quotes libgit2 leaves the call arguments out", async () => {
		const error = fetchError("reference 'refs/heads/gone' not found", 1, 4, 3);
		expect(error).toBeInstanceOf(GitError);

		const text = await errorMessageOf(error);
		expect(text).toContain("reference 'refs/heads/gone' not found");
		expect(text).not.toMatch(/Args|jane@example.com/);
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
	test("a local libgit2 failure of the count keeps the catalog out of the result, as before", async () => {
		const count = rustError("cannot locate local branch 'HEAD'", 1, 4, 3, "count_changed_files");

		expect(await syncCountOf({ count })).toBeUndefined();
		// The real storage fetches and counts in one call, so the count's failure comes out of `fetch` too.
		expect(await syncCountOf({ fetch: count })).toBeUndefined();
	});

	test("a failed healthcheck during the count shows the broken-repository title", async () => {
		expect(
			(await syncCountOf({ count: rustError("object not found", 3, 9, 3, "count_changed_files") })).errorMessage,
		).toBe(t("git.error.broken.healthcheck.title"));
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

	test.each([true, false])("keeps the catalog's counts in the answer (fetch requested: %s)", async (shouldFetch) => {
		catalogStorage();
		await getAllSyncCount.do({ ctx: {} as never });

		const counts = await countsWithHeldSlot({ shouldFetch });

		expect(counts.catalog).toEqual(count);
	});

	test("reads nothing from the repository of the held catalog", async () => {
		const storage = catalogStorage();
		await getAllSyncCount.do({ ctx: {} as never });

		await countsWithHeldSlot({ shouldFetch: true, resetSyncCount: true });

		expect(storage.getSourceName).toHaveBeenCalledTimes(1);
		expect(storage.getSyncCount).toHaveBeenCalledTimes(1);
		expect(storage.fetch).not.toHaveBeenCalled();
		expect(storage.updateSyncCount).not.toHaveBeenCalled();
	});

	test("leaves out a held catalog it has not counted yet, without reading its repository", async () => {
		const storage = catalogStorage();

		expect(await countsWithHeldSlot({ shouldFetch: true, resetSyncCount: true })).toEqual({});

		expect(storage.getSourceName).not.toHaveBeenCalled();
		expect(storage.fetch).not.toHaveBeenCalled();
		expect(storage.updateSyncCount).not.toHaveBeenCalled();
		expect(storage.getSyncCount).not.toHaveBeenCalled();
	});
});
