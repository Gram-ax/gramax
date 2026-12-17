import Path from "@core/FileProvider/Path/Path";
import finalizeConflictOperation from "@ext/git/core/GitConflict/logic/finalizeConflictOperation";
import type {
	ArticleConflictRecord,
	ConflictManifest,
	PendingConflictOperation,
} from "@ext/git/core/GitConflict/model/ArticleConflict";

const operation = (overrides: Partial<PendingConflictOperation> = {}): PendingConflictOperation => ({
	branchNameBefore: null,
	commitHeadBefore: null,
	deleteAfterMerge: false,
	incomingParentOid: "incoming-oid",
	isMergeRequest: false,
	kind: "merge",
	oursBranch: "master",
	squash: false,
	stashOids: [],
	theirsBranch: "feature",
	...overrides,
});

const record = (path: string, operationId = "operation-1"): ArticleConflictRecord => ({
	base: null,
	incoming: null,
	incomingCommit: { authorEmail: "", authorName: "", oid: "incoming-oid", timestamp: 0 },
	mineFallback: null,
	operationId,
	properties: [],
	path,
	unresolvedCount: 1,
});

const setup = (manifest: Partial<ConflictManifest>) => {
	const removeOperation = jest.fn();
	const apply = jest.fn();
	const gvc = {
		add: jest.fn(),
		commit: jest.fn(),
		deleteStash: jest.fn(),
		formatMergeMessage: jest.fn(async () => "Merge feature"),
	};
	const repo = {
		resetCachedStatus: jest.fn(),
		noteSettledByConflicts: jest.fn(),
		conflictManifest: {
			apply,
			read: async () => ({ files: {}, operations: {}, version: 1, ...manifest }),
			removeOperation,
			sweepSnapshots: jest.fn(),
		},
		deleteBranch: jest.fn(),
		fileProvider: { delete: jest.fn() },
		gvc,
		path: new Path("catalog"),
		storage: { push: jest.fn() },
	};
	return { apply, gvc, removeOperation, repo };
};

const data = { userName: "Test", userEmail: "test@test.com" } as never;

describe("finalizeConflictOperation", () => {
	test("does nothing while an article conflict is still open", async () => {
		const { gvc, repo, removeOperation } = setup({
			files: { "article.md": record("article.md") },
			operations: { "operation-1": operation() },
		});

		expect(await finalizeConflictOperation(repo as never, data)).toBe(false);
		expect(gvc.commit).not.toHaveBeenCalled();
		expect(removeOperation).not.toHaveBeenCalled();
	});

	test("does nothing while a dispute that lives outside the text is still open", async () => {
		const settled = { ...record("article.md"), unresolvedCount: 0, properties: [{ key: "title" }] as never };
		const { gvc, repo } = setup({
			files: { "article.md": settled },
			operations: { "operation-1": operation() },
		});

		expect(await finalizeConflictOperation(repo as never, data)).toBe(false);
		expect(gvc.commit).not.toHaveBeenCalled();
	});

	test("finishes once nothing is left to resolve, settling the records it kept for the reader", async () => {
		const settled = { ...record("article.md"), unresolvedCount: 0 };
		const { apply, gvc, repo } = setup({
			files: { "article.md": settled },
			operations: { "operation-1": operation() },
		});

		expect(await finalizeConflictOperation(repo as never, data)).toBe(true);
		// Forced: git has held the path unmerged since the merge, and a plain add would skip it.
		expect(gvc.add).toHaveBeenCalledWith([new Path("article.md")], true);
		expect(apply).toHaveBeenCalledWith({ remove: ["article.md"] });
		expect(gvc.commit).toHaveBeenCalled();
	});

	test("does nothing when no operation is pending", async () => {
		const { gvc, repo } = setup({ files: {}, operations: {} });

		expect(await finalizeConflictOperation(repo as never, data)).toBe(false);
		expect(gvc.commit).not.toHaveBeenCalled();
	});

	test("commits the merge against the exact incoming revision once the last conflict is gone", async () => {
		const { gvc, repo, removeOperation } = setup({ files: {}, operations: { "operation-1": operation() } });

		expect(await finalizeConflictOperation(repo as never, data)).toBe(true);
		expect(gvc.commit).toHaveBeenCalledWith("Merge feature", data, ["master", "incoming-oid"]);
		expect(repo.storage.push).toHaveBeenCalledWith(data);
		expect(removeOperation).toHaveBeenCalledWith("operation-1");
	});

	test("keeps one parent for a squash merge", async () => {
		const { gvc, repo } = setup({ files: {}, operations: { "operation-1": operation({ squash: true }) } });

		await finalizeConflictOperation(repo as never, data);

		expect(gvc.commit).toHaveBeenCalledWith("Merge feature", data, ["master"]);
	});

	test("deletes the merged branch when the operation asked for it", async () => {
		const { repo } = setup({ files: {}, operations: { "operation-1": operation({ deleteAfterMerge: true }) } });

		await finalizeConflictOperation(repo as never, data);

		expect(repo.deleteBranch).toHaveBeenCalledWith("feature", data);
	});

	test("drops the stash a stash conflict was carrying and commits nothing", async () => {
		const { gvc, repo, removeOperation } = setup({
			files: {},
			operations: { "operation-1": operation({ kind: "stash", stashOids: ["stash-oid"] }) },
		});

		expect(await finalizeConflictOperation(repo as never, data)).toBe(true);
		expect(gvc.deleteStash).toHaveBeenCalled();
		expect(gvc.commit).not.toHaveBeenCalled();
		expect(removeOperation).toHaveBeenCalledWith("operation-1");
	});

	// One stash per conflicting round: a sync that conflicted while an earlier conflict was open put its
	// own work aside too, and a stash left in `refs/stash` is replayed by the next catalog open.
	test("drops every stash the operation put aside", async () => {
		const { gvc, repo } = setup({
			files: {},
			operations: {
				"operation-1": operation({ kind: "stash", stashOids: ["stash-first", "stash-second"] }),
			},
		});

		expect(await finalizeConflictOperation(repo as never, data)).toBe(true);
		expect(gvc.deleteStash).toHaveBeenCalledTimes(2);
	});

	test("leaves a merge for a caller that has credentials", async () => {
		const { gvc, repo, removeOperation } = setup({ files: {}, operations: { "operation-1": operation() } });

		expect(await finalizeConflictOperation(repo as never, null)).toBe(false);
		expect(gvc.commit).not.toHaveBeenCalled();
		expect(removeOperation).not.toHaveBeenCalled();
	});

	test("drops a stash without credentials", async () => {
		const { repo, removeOperation } = setup({
			files: {},
			operations: { "operation-1": operation({ kind: "stash", stashOids: ["stash-oid"] }) },
		});

		expect(await finalizeConflictOperation(repo as never, null)).toBe(true);
		expect(removeOperation).toHaveBeenCalledWith("operation-1");
	});

	// Two conflicting pulls, the first still deferred when the second lands. Finalizing them as one
	// commits the older operation's revision for both and leaves the second's stash behind.
	test("finishes each pending operation with the records that belong to it", async () => {
		const { apply, gvc, removeOperation, repo } = setup({
			files: {
				"first.md": { ...record("first.md", "operation-1"), unresolvedCount: 0 },
				"second.md": { ...record("second.md", "operation-2"), unresolvedCount: 0 },
			},
			operations: {
				"operation-1": operation({ incomingParentOid: "first-oid" }),
				"operation-2": operation({ incomingParentOid: "second-oid" }),
			},
		});

		expect(await finalizeConflictOperation(repo as never, data)).toBe(true);

		expect(apply).toHaveBeenCalledWith({ remove: ["first.md"] });
		expect(apply).toHaveBeenCalledWith({ remove: ["second.md"] });
		expect(removeOperation).toHaveBeenCalledWith("operation-1");
		expect(removeOperation).toHaveBeenCalledWith("operation-2");
		expect(gvc.commit).toHaveBeenCalledWith("Merge feature", data, ["master", "first-oid"]);
		expect(gvc.commit).toHaveBeenCalledWith("Merge feature", data, ["master", "second-oid"]);
	});
});

// An operation that finished while one of its records was still open leaves that record behind, and
// nothing holds the manifest open any more: without this the catalog keeps a settled conflict for good.
test("sweeps records whose operation is already gone", async () => {
	const { apply, gvc, repo } = setup({
		files: { "article.md": { ...record("article.md"), unresolvedCount: 0 } },
		operations: {},
	});

	expect(await finalizeConflictOperation(repo as never, data)).toBe(true);
	expect(gvc.add).toHaveBeenCalledWith([new Path("article.md")], true);
	expect(apply).toHaveBeenCalledWith({ remove: ["article.md"] });
});

test("stages materialized incoming resources and reports them as settled for stash operations", async () => {
	const settled = {
		...record("new/article.md"),
		materializedResources: ["new/pic.webp"],
		unresolvedCount: 0,
	};
	const { gvc, repo } = setup({
		files: { "new/article.md": settled },
		operations: { "operation-1": operation({ kind: "stash", stashOids: ["stash-oid"] }) },
	});

	expect(await finalizeConflictOperation(repo as never, data)).toBe(true);
	expect(gvc.add).toHaveBeenCalledWith([new Path("new/article.md"), new Path("new/pic.webp")], true);
	expect(repo.noteSettledByConflicts).toHaveBeenCalledWith([new Path("new/article.md"), new Path("new/pic.webp")]);
});
