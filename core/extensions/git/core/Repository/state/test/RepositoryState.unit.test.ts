import ApplicationCache from "@app/cache/ApplicationCache";
import type { PendingConflictOperation } from "@ext/git/core/GitConflict/model/ArticleConflict";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import DiskFileProvider from "../../../../../../logic/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "../../../../../../logic/FileProvider/Path/Path";
import GitVersionControl from "../../../GitVersionControl/GitVersionControl";
import type { RepositoryStashConflictState } from "../RepositoryState";

const mockUserData: SourceData = {
	sourceType: SourceType.gitHub,
	userEmail: "test-email@email.com",
	userName: "test user",
};

const path = (path: string) => new Path(path);
const repPath = (path: string) => new Path(["testRep", path]);
async function writeFile(path: string, content: string): Promise<Path> {
	await dfp.write(repPath(path), content);
	return new Path(path);
}
const commit = async (
	gvc: GitVersionControl,
	files: { [filePath: string]: string | null },
	message = "change files",
): Promise<void> => {
	await Promise.all(
		Object.entries(files).map(async ([path, content]) => {
			await dfp.write(repPath(path), content);
		}),
	);
	await gvc.add(Object.keys(files).map(path), true);
	return gvc.commit(message, mockUserData);
};

const dfp = new DiskFileProvider(__dirname);

let repo: WorkdirRepository;
let gvc: GitVersionControl;

describe("RepositoryState.abortMerge — stashConflict", () => {
	beforeEach(async () => {
		await dfp.mkdir(path("testRep"));
		await GitVersionControl.init(dfp, path("testRep"), mockUserData);
		gvc = new GitVersionControl(path("testRep"), dfp);
		await commit(gvc, { "1.txt": "init" });
		const storage = new GitStorage(path("testRep"), dfp);
		repo = new WorkdirRepository(path("testRep"), dfp, gvc, storage, new ApplicationCache(), false);
	});

	afterEach(async () => {
		await dfp.delete(path("testRep"));
		await RepositoryProvider.resetRepo();
		repo = null;
		gvc = null;
	});

	test("re-arms a fresh stashConflict instead of resetting state when the reapply conflicts again", async () => {
		await writeFile("1.txt", "user's local edit");
		const stashHash = await gvc.stash();

		await commit(gvc, { "1.txt": "diverged content" });
		const commitHeadBefore = (await gvc.getCommitHash()).toString();

		const state = await repo.getState();
		const seedState: RepositoryStashConflictState = {
			value: "stashConflict",
			data: {
				conflictFiles: [],
				reverseMerge: true,
				stashHash: stashHash.toString(),
				commitHeadBefore,
			},
		};
		await state.saveState(seedState);

		await state.abortMerge(mockUserData);

		expect(state.inner.value).toBe("stashConflict");
		if (state.inner.value !== "stashConflict") throw new Error("unreachable");
		expect(state.inner.data.conflictFiles.length).toBeGreaterThan(0);
		expect(state.inner.data.stashHash).toBe(stashHash.toString());

		const stashes = await gvc.listStashes();
		expect(stashes.some((s) => s.oid === stashHash.toString())).toBe(true);

		await state.resolveMerge([{ path: "1.txt", content: "resolved by hand" }], mockUserData);
		expect((await state.getState()).value).toBe("default");
		expect(await dfp.read(repPath("1.txt"))).toBe("resolved by hand");
		expect((await gvc.listStashes()).some((s) => s.oid === stashHash.toString())).toBe(false);
	});

	test("a second abort on an already re-armed stashConflict gives up instead of looping forever", async () => {
		await writeFile("1.txt", "user's local edit");
		const stashHash = await gvc.stash();

		await commit(gvc, { "1.txt": "diverged content" });
		const commitHeadBefore = (await gvc.getCommitHash()).toString();

		const state = await repo.getState();
		const seedState: RepositoryStashConflictState = {
			value: "stashConflict",
			data: {
				conflictFiles: [],
				reverseMerge: true,
				stashHash: stashHash.toString(),
				commitHeadBefore,
			},
		};
		await state.saveState(seedState);

		await state.abortMerge(mockUserData);
		expect(state.inner.value).toBe("stashConflict");
		if (state.inner.value !== "stashConflict") throw new Error("unreachable");
		expect(state.inner.data.stashReapplyFailed).toBe(true);

		await state.abortMerge(mockUserData);

		expect((await state.getState()).value).toBe("default");
		expect(await dfp.read(repPath("1.txt"))).toBe("diverged content");

		const stashes = await gvc.listStashes();
		expect(stashes.some((s) => s.oid === stashHash.toString())).toBe(false);
	});

	test("the next catalog open after two aborts neither raises the conflict again nor stashes later edits", async () => {
		await writeFile("1.txt", "user's local edit");
		const stashHash = await gvc.stash();

		await commit(gvc, { "1.txt": "diverged content", "2.txt": "committed" });
		const commitHeadBefore = (await gvc.getCommitHash()).toString();

		const state = await repo.getState();
		await state.saveState({
			value: "stashConflict",
			data: { conflictFiles: [], reverseMerge: true, stashHash: stashHash.toString(), commitHeadBefore },
		});
		await state.abortMerge(mockUserData);
		await state.abortMerge(mockUserData);
		expect((await state.getState()).value).toBe("default");

		await writeFile("2.txt", "edited after cancelling");

		const reopened = new WorkdirRepository(
			path("testRep"),
			dfp,
			gvc,
			new GitStorage(path("testRep"), dfp),
			new ApplicationCache(),
			false,
		);
		expect((await reopened.getState()).inner.value).toBe("default");
		expect(await dfp.read(repPath("1.txt"))).toBe("diverged content");
		expect(await dfp.read(repPath("2.txt"))).toBe("edited after cancelling");
		expect(await gvc.listStashes()).toEqual([]);
	});
});

const deferredOperation = (commitHeadBefore: string, stashOid: string): PendingConflictOperation => ({
	branchNameBefore: null,
	commitHeadBefore,
	deleteAfterMerge: false,
	incomingParentOid: "",
	isMergeRequest: false,
	kind: "stash",
	oursBranch: "",
	squash: false,
	stashOids: [stashOid],
	theirsBranch: "",
});

describe("RepositoryState.abortMerge — deferred operation", () => {
	beforeEach(async () => {
		await dfp.mkdir(path("testRep"));
		await GitVersionControl.init(dfp, path("testRep"), mockUserData);
		gvc = new GitVersionControl(path("testRep"), dfp);
		await commit(gvc, { "1.txt": "init" });
		repo = new WorkdirRepository(
			path("testRep"),
			dfp,
			gvc,
			new GitStorage(path("testRep"), dfp),
			new ApplicationCache(),
			false,
		);
	});

	afterEach(async () => {
		await dfp.delete(path("testRep"));
		await RepositoryProvider.resetRepo();
		repo = null;
		gvc = null;
	});

	test("a replay that conflicts raises a stashConflict right away, which the next catalog open keeps as it is", async () => {
		await writeFile("1.txt", "user's local edit");
		const stashHash = (await gvc.stash()).toString();
		await commit(gvc, { "1.txt": "diverged content", "2.txt": "committed" });
		const commitHeadBefore = (await gvc.getCommitHash()).toString();
		await repo.conflictManifest.saveOperation("operation", deferredOperation(commitHeadBefore, stashHash));

		const state = await repo.getState();
		expect(await state.abortMerge(mockUserData)).toBe(true);

		const inner = state.inner;
		if (inner.value !== "stashConflict") throw new Error(`expected a stashConflict, got ${inner.value}`);
		expect(inner.data).toMatchObject({ commitHeadBefore, stashHash, stashReapplyFailed: true });
		expect(inner.data.conflictFiles.map((file) => file.path)).toEqual(["1.txt"]);
		expect(await dfp.read(repPath("1.txt"))).toContain("<<<<<<< Updated upstream");
		expect((await repo.conflictManifest.read()).operations).toEqual({});

		await writeFile("2.txt", "edited during the conflict");

		const reopened = new WorkdirRepository(
			path("testRep"),
			dfp,
			gvc,
			new GitStorage(path("testRep"), dfp),
			new ApplicationCache(),
			false,
		);
		const reopenedState = await reopened.getState();
		expect(reopenedState.inner.value).toBe("stashConflict");
		expect(await dfp.read(repPath("2.txt"))).toBe("edited during the conflict");
		expect((await gvc.listStashes()).map((stash) => stash.oid)).toEqual([stashHash]);

		await reopenedState.abortMerge(mockUserData);

		expect(reopenedState.inner.value).toBe("default");
		expect(await dfp.read(repPath("1.txt"))).toBe("diverged content");
		expect(await gvc.listStashes()).toEqual([]);
	});

	test("a clean replay puts the changes back and drops the stash", async () => {
		const commitHeadBefore = (await gvc.getCommitHash()).toString();
		await writeFile("1.txt", "user's local edit");
		const stashHash = (await gvc.stash()).toString();
		await repo.conflictManifest.saveOperation("operation", deferredOperation(commitHeadBefore, stashHash));

		const state = await repo.getState();
		expect(await state.abortMerge(mockUserData)).toBe(true);

		expect(state.inner.value).toBe("default");
		expect(await dfp.read(repPath("1.txt"))).toBe("user's local edit");
		expect(await gvc.listStashes()).toEqual([]);
	});
});
