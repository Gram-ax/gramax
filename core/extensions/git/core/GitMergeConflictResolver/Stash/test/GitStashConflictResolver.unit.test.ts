import ApplicationCache from "@app/cache/ApplicationCache";
import type { PendingConflictOperation } from "@ext/git/core/GitConflict/model/ArticleConflict";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import type { RepositoryStashConflictState } from "@ext/git/core/Repository/state/RepositoryState";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import DiskFileProvider from "../../../../../../logic/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "../../../../../../logic/FileProvider/Path/Path";
import GitVersionControl from "../../../GitVersionControl/GitVersionControl";
import GitStashConflictResolver from "../GitStashConflictResolver";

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
	if (!files) return gvc.commit(message, mockUserData);
	await Promise.all(
		Object.entries(files).map(async ([path, content]) => {
			await dfp.write(repPath(path), content);
		}),
	);
	await gvc.add(Object.keys(files).map(path), true);
	return gvc.commit(message, mockUserData);
};

const dfp = new DiskFileProvider(__dirname);

let resolver: GitStashConflictResolver;
let gvc: GitVersionControl;

const CONFLICT_CONTENT = `<<<<<<< Updated upstream
conflict content ours
=======
conflict content theirs
>>>>>>> Stashed changes
`;

describe("GitStashConflictResolver", () => {
	beforeEach(async () => {
		await dfp.mkdir(path("testRep"));
		await GitVersionControl.init(dfp, path("testRep"), mockUserData);
		gvc = new GitVersionControl(path("testRep"), dfp);
		await commit(gvc, { "1.txt": "init" });
		const storage = new GitStorage(path("testRep"), dfp);
		const repo = new WorkdirRepository(path("testRep"), dfp, gvc, storage, new ApplicationCache());
		resolver = new GitStashConflictResolver(repo, dfp, path("testRep"));
	});

	afterEach(async () => {
		await dfp.delete(path("testRep"));
		await RepositoryProvider.resetRepo();
		resolver = null;
		gvc = null;
	});

	test("Прерывает слияние", async () => {
		const hashBefore = (await gvc.getCommitHash()).toString();
		await writeFile("1.txt", "conflict content theirs");
		const statusBefore = await gvc.getChanges();
		const stashHash = await gvc.stash();

		await commit(gvc, { "1.txt": "conflict content ours" });
		await gvc.applyStash(stashHash, { deleteAfterApply: false });
		expect(await dfp.read(repPath("1.txt"))).toEqual(CONFLICT_CONTENT);

		const state: RepositoryStashConflictState = {
			value: "stashConflict",
			data: {
				conflictFiles: null,
				reverseMerge: null,
				stashHash: stashHash.toString(),
				commitHeadBefore: hashBefore,
			},
		};

		const conflicts = await resolver.abortMerge(state, mockUserData);

		expect(conflicts).toEqual([]);
		expect(await gvc.getChanges()).toEqual(statusBefore);
		expect((await gvc.getCommitHash()).toString()).toEqual(hashBefore);
		expect(await dfp.read(repPath("1.txt"))).toEqual("conflict content theirs");
	});

	test("Решает конфликт слияния", async () => {
		const resolvedMergeFiles = [{ path: "1.txt", content: "conflict content ours and theirs :)" }];
		await writeFile("1.txt", "conflict content theirs");
		const hashBefore = (await gvc.getCommitHash()).toString();
		const stashHash = await gvc.stash();

		await commit(gvc, { "1.txt": "conflict content ours" });
		await gvc.applyStash(stashHash, { deleteAfterApply: false });
		expect(await dfp.read(repPath("1.txt"))).toEqual(CONFLICT_CONTENT);

		const state: RepositoryStashConflictState = {
			value: "stashConflict",
			data: {
				conflictFiles: null,
				reverseMerge: null,
				stashHash: stashHash.toString(),
				commitHeadBefore: hashBefore,
			},
		};

		await expect(resolver.resolveConflictedFiles(resolvedMergeFiles, state, mockUserData)).resolves.toBeUndefined();
		expect(await dfp.read(repPath("1.txt"))).toBe("conflict content ours and theirs :)");
		expect((await gvc.getCommitHash()).toString()).not.toEqual(hashBefore);
	});

	test("Не теряет stash и сообщает о повторном конфликте, если накат стеша тоже конфликтует", async () => {
		await writeFile("1.txt", "user's local edit");
		const stashHash = await gvc.stash();

		// `commitHeadBefore` is not the commit the stash was taken from, so the replay conflicts.
		await commit(gvc, { "1.txt": "diverged content" });
		const commitHeadBefore = (await gvc.getCommitHash()).toString();

		const state: RepositoryStashConflictState = {
			value: "stashConflict",
			data: {
				conflictFiles: null,
				reverseMerge: null,
				stashHash: stashHash.toString(),
				commitHeadBefore,
			},
		};

		const conflicts = await resolver.abortMerge(state, mockUserData);

		expect(conflicts.length).toBeGreaterThan(0);
		expect(await dfp.read(repPath("1.txt"))).toEqual(
			`<<<<<<< Updated upstream\ndiverged content\n=======\nuser's local edit\n>>>>>>> Stashed changes\n`,
		);

		const stashes = await gvc.listStashes();
		expect(stashes.some((s) => s.oid === stashHash.toString())).toBe(true);
	});

	test("не накатывает stash повторно и удаляет его, когда stashReapplyFailed уже выставлен", async () => {
		await writeFile("1.txt", "user's local edit");
		const stashHash = await gvc.stash();

		await commit(gvc, { "1.txt": "diverged content" });
		const commitHeadBefore = (await gvc.getCommitHash()).toString();

		const state: RepositoryStashConflictState = {
			value: "stashConflict",
			data: {
				conflictFiles: null,
				reverseMerge: null,
				stashHash: stashHash.toString(),
				commitHeadBefore,
				stashReapplyFailed: true,
			},
		};

		const conflicts = await resolver.abortMerge(state, mockUserData);

		expect(conflicts).toEqual([]);
		expect(await dfp.read(repPath("1.txt"))).toBe("diverged content");

		const stashes = await gvc.listStashes();
		expect(stashes.some((s) => s.oid === stashHash.toString())).toBe(false);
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

	test("abortDeferred удаляет stash после чистого наката", async () => {
		const commitHeadBefore = (await gvc.getCommitHash()).toString();
		await writeFile("1.txt", "user's local edit");
		const stashHash = await gvc.stash();

		const conflicts = await resolver.abortDeferred(
			deferredOperation(commitHeadBefore, stashHash.toString()),
			mockUserData,
		);

		expect(conflicts).toEqual([]);
		expect(await dfp.read(repPath("1.txt"))).toBe("user's local edit");
		expect((await gvc.listStashes()).some((s) => s.oid === stashHash.toString())).toBe(false);
	});

	test("abortDeferred отдаёт конфликт повторного наката и оставляет stash", async () => {
		await writeFile("1.txt", "user's local edit");
		const stashHash = await gvc.stash();
		await commit(gvc, { "1.txt": "diverged content" });
		const commitHeadBefore = (await gvc.getCommitHash()).toString();

		const conflicts = await resolver.abortDeferred(
			deferredOperation(commitHeadBefore, stashHash.toString()),
			mockUserData,
		);

		expect(conflicts.map((conflict) => conflict.path)).toEqual(["1.txt"]);
		expect(await dfp.read(repPath("1.txt"))).toContain("<<<<<<< Updated upstream");
		expect((await gvc.listStashes()).some((s) => s.oid === stashHash.toString())).toBe(true);
	});
});
