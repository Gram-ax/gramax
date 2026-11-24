/**
 * @jest-environment node
 */

import { execSync } from "node:child_process";
import fs from "node:fs";
import finalizeConflictOperation from "@ext/git/core/GitConflict/logic/finalizeConflictOperation";
import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import FileRepository from "@ext/git/core/Repository/test/utils/FileRepository";
import type WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";

const ARTICLE = "article.md";
const sourceData = FileRepository.sourceData;

const git = (cwd: string, command: string) => execSync(`git ${command}`, { cwd, stdio: "pipe" }).toString().trim();

const commitArticle = (cwd: string, content: string, message: string) => {
	fs.writeFileSync(`${cwd}/${ARTICLE}`, content);
	git(cwd, "add .");
	git(cwd, `commit -m "${message}"`);
};

let fr: FileRepository;
let repo: WorkdirRepository;
let repoPath: string;

const record = (): ArticleConflictRecord => ({
	base: null,
	incoming: null,
	incomingCommit: { authorEmail: "", authorName: "", oid: git(repoPath, "rev-parse feature"), timestamp: 0 },
	mineFallback: null,
	operationId: "operation-1",
	properties: [],
	path: ARTICLE,
	unresolvedCount: 1,
});

const conflictingMerge = async ({ alsoTheirs = false }: { alsoTheirs?: boolean } = {}) => {
	commitArticle(repoPath, "First\n", "seed");
	if (alsoTheirs) {
		fs.writeFileSync(`${repoPath}/other.md`, "Untouched by me\n");
		git(repoPath, "add .");
		git(repoPath, 'commit -m "other"');
	}
	git(repoPath, "push");
	git(repoPath, "checkout -b feature");
	if (alsoTheirs) {
		fs.writeFileSync(`${repoPath}/other.md`, "Changed by them\n");
		git(repoPath, "add .");
		git(repoPath, 'commit -m "their other"');
	}
	commitArticle(repoPath, "First, theirs\n", "theirs");
	git(repoPath, "checkout master");
	commitArticle(repoPath, "First, mine\n", "mine");

	const commitHeadBefore = git(repoPath, "rev-parse HEAD");
	const conflictFiles = await repo.gvc.mergeBranch(sourceData, { theirs: "feature" });
	const state = await repo.getState();
	await state.saveState({
		data: {
			branchNameBefore: "master",
			commitHeadBefore,
			conflictFiles,
			deleteAfterMerge: false,
			reverseMerge: false,
			squash: false,
			theirs: "feature",
		},
		value: "mergeConflict",
	});
	return state;
};

describe("a merge held open by an article conflict", () => {
	beforeEach(() => {
		fr = new FileRepository(__dirname);
		({ firstInstance: repo } = fr.create());
		repoPath = fr.firstPath;
	});

	afterEach(async () => {
		await RepositoryProvider.resetRepo();
		fr.clear();
		fr = null;
		jest.restoreAllMocks();
	});

	test("resolving the other files makes no merge commit and leaves the repository usable", async () => {
		const state = await conflictingMerge();
		await repo.conflictManifest.saveConflict(record());
		const headBefore = git(repoPath, "rev-parse HEAD");

		await state.resolveMerge([], sourceData);

		expect(git(repoPath, "rev-parse HEAD")).toBe(headBefore);
		expect((await repo.getState()).inner.value).toBe("default");
		const manifest = await repo.conflictManifest.read();
		expect(Object.keys(manifest.operations)).toEqual(["operation-1"]);
		expect(manifest.operations["operation-1"]).toMatchObject({ kind: "merge", theirsBranch: "feature" });
	});

	/**
	 * The branch may move while the reader is deciding. The merge commit records the revision that was
	 * actually merged, so the parent is the frozen oid and not wherever `feature` has got to.
	 */
	test("the merge commit arrives once the last conflict is gone, against the revision it merged", async () => {
		const state = await conflictingMerge();
		await repo.conflictManifest.saveConflict(record());
		const incomingOid = git(repoPath, "rev-parse feature");
		await state.resolveMerge([], sourceData);

		// Plumbing, not a checkout: the index still holds the conflict stages, which is the whole point
		// of the deferral, and git refuses to switch branches over them.
		const moved = git(repoPath, `commit-tree ${incomingOid}^{tree} -p ${incomingOid} -m "theirs moved on"`);
		git(repoPath, `branch -f feature ${moved}`);
		expect(moved).not.toBe(incomingOid);

		fs.writeFileSync(`${repoPath}/${ARTICLE}`, "First, resolved by hand\n");
		git(repoPath, "add .");
		await repo.conflictManifest.removeConflict(ARTICLE);

		expect(await finalizeConflictOperation(repo, sourceData)).toBe(true);

		const parents = git(repoPath, "rev-list --parents -n 1 HEAD").split(" ");
		expect(parents).toHaveLength(3);
		expect(parents[2]).toBe(incomingOid);
		expect(Object.keys((await repo.conflictManifest.read()).operations)).toEqual([]);
	});

	test("the finalizer waits while a conflict is still recorded", async () => {
		const state = await conflictingMerge();
		await repo.conflictManifest.saveConflict(record());
		await state.resolveMerge([], sourceData);
		const headBefore = git(repoPath, "rev-parse HEAD");

		expect(await finalizeConflictOperation(repo, sourceData)).toBe(false);
		expect(git(repoPath, "rev-parse HEAD")).toBe(headBefore);
	});
	// Calling the sync off has to put the catalog back as it stood before it, not only the articles
	// that conflicted: the pull already wrote every file that merged cleanly.
	test("calling off a deferred merge takes back the files that never conflicted", async () => {
		const state = await conflictingMerge({ alsoTheirs: true });
		await repo.conflictManifest.saveConflict(record());
		await state.resolveMerge([], sourceData);

		expect(await state.abortMerge(sourceData)).toBe(true);

		expect(fs.readFileSync(`${repoPath}/other.md`).toString()).toBe("Untouched by me\n");
		expect(fs.readFileSync(`${repoPath}/${ARTICLE}`).toString()).toBe("First, mine\n");
	});
});
