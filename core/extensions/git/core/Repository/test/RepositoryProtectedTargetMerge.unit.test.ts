import ApplicationCache from "@app/cache/ApplicationCache";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type Storage from "@ext/storage/logic/Storage";

const source: GitSourceData = {
	sourceType: SourceType.git,
	userEmail: "test@example.com",
	userName: "test",
	domain: "gitlab.example.com",
	token: "token",
};

const conflictFile = { path: "docs/a.md", status: "bothModified" };

const mountRepository = () => {
	const storage = {
		fetch: jest.fn().mockResolvedValue(undefined),
		getRemoteName: jest.fn().mockResolvedValue("origin"),
		push: jest.fn().mockResolvedValue(undefined),
		updateSyncCount: jest.fn().mockResolvedValue(undefined),
		events: { on: jest.fn() },
	};
	const gvc = {
		getChanges: jest.fn().mockResolvedValue([]),
		getCurrentBranch: jest.fn().mockResolvedValue({ toString: () => "feature" }),
		getCurrentVersion: jest.fn().mockResolvedValue({ toString: () => "head-oid" }),
		getHeadCommit: jest.fn().mockResolvedValue({ toString: () => "target-oid" }),
		hasMergeConflictsWithRemoteBranch: jest.fn().mockResolvedValue([]),
		mergeBranch: jest.fn().mockResolvedValue([]),
		reset: jest.fn().mockResolvedValue(undefined),
		update: jest.fn(),
	};
	const repo = new WorkdirRepository(
		new Path("docs"),
		new DiskFileProvider("/workspace"),
		gvc as unknown as GitVersionControl,
		storage as unknown as Storage,
		new ApplicationCache(),
		false,
	);
	const checkout = jest.spyOn(repo, "checkout").mockResolvedValue({ files: [], paths: [] });
	const publish = jest.spyOn(repo, "publish").mockResolvedValue(undefined);
	const deleteBranch = jest.spyOn(repo, "deleteBranch").mockResolvedValue(undefined);
	const state = Reflect.get(repo, "_state") as {
		saveState: jest.Mock;
		mergeConflictResolver: { convertToMergeResultContent: jest.Mock };
	};
	const saveState = jest.spyOn(state, "saveState").mockResolvedValue(undefined);
	jest.spyOn(state.mergeConflictResolver, "convertToMergeResultContent").mockResolvedValue([
		{ ...conflictFile, content: "<<<", title: "A" } as never,
	]);

	return { repo, storage, gvc, checkout, publish, deleteBranch, saveState };
};

test("merges into protected target normally when pre-check finds no conflicts", async () => {
	const { repo, storage, gvc, checkout, publish, deleteBranch } = mountRepository();

	const result = await repo.merge({
		data: source,
		targetBranch: "master",
		deleteAfterMerge: true,
		squash: true,
		mergeTargetOnConflict: true,
	});

	expect(result).toEqual([]);
	expect(storage.fetch).toHaveBeenCalledWith(source);
	expect(gvc.hasMergeConflictsWithRemoteBranch).toHaveBeenCalledWith("origin/master", source);
	expect(checkout).toHaveBeenCalledWith({ data: source, branch: "master" });
	expect(gvc.mergeBranch).toHaveBeenCalledWith(source, {
		theirs: "feature",
		squash: true,
		isMergeRequest: undefined,
	});
	expect(publish).toHaveBeenCalledWith({ data: source, onlyPush: true, restoreIfFail: false });
	expect(deleteBranch).toHaveBeenCalledWith("feature", source);
});

test("merges remote target into source branch when pre-check detects conflicts", async () => {
	const { repo, gvc, checkout, publish, deleteBranch, saveState } = mountRepository();
	gvc.hasMergeConflictsWithRemoteBranch.mockResolvedValue(["docs/a.md"]);
	gvc.mergeBranch.mockResolvedValue([conflictFile]);

	const result = await repo.merge({
		data: source,
		targetBranch: "master",
		deleteAfterMerge: true,
		squash: true,
		mergeTargetOnConflict: true,
	});

	expect(result).toHaveLength(1);
	expect(checkout).not.toHaveBeenCalled();
	expect(publish).not.toHaveBeenCalled();
	expect(deleteBranch).not.toHaveBeenCalled();
	expect(gvc.mergeBranch).toHaveBeenCalledWith(source, {
		theirs: "origin/master",
		squash: false,
		isMergeRequest: false,
	});
	expect(saveState).toHaveBeenCalledWith({
		value: "mergeConflict",
		data: {
			theirs: "origin/master",
			commitHeadBefore: "head-oid",
			conflictFiles: [conflictFile],
			deleteAfterMerge: false,
			reverseMerge: false,
			squash: false,
			isMergeRequest: false,
		},
	});
});

test("aborts target merge and falls back to source branch if conflict happens after pre-check", async () => {
	const { repo, gvc, checkout, deleteBranch, saveState } = mountRepository();
	gvc.hasMergeConflictsWithRemoteBranch.mockResolvedValue([]);
	gvc.mergeBranch.mockResolvedValueOnce([conflictFile]).mockResolvedValueOnce([conflictFile]);

	const result = await repo.merge({
		data: source,
		targetBranch: "master",
		deleteAfterMerge: true,
		squash: true,
		mergeTargetOnConflict: true,
	});

	expect(result).toHaveLength(1);
	expect(checkout).toHaveBeenNthCalledWith(1, { data: source, branch: "master" });
	expect(gvc.reset).toHaveBeenCalledWith({ mode: "hard" });
	expect(checkout).toHaveBeenNthCalledWith(2, { data: source, branch: "feature", restoring: true });
	expect(gvc.mergeBranch).toHaveBeenNthCalledWith(2, source, {
		theirs: "origin/master",
		squash: false,
		isMergeRequest: false,
	});
	expect(deleteBranch).not.toHaveBeenCalled();
	expect(saveState).toHaveBeenCalledWith(
		expect.objectContaining({
			value: "mergeConflict",
			data: expect.objectContaining({
				theirs: "origin/master",
				deleteAfterMerge: false,
				reverseMerge: false,
				squash: false,
			}),
		}),
	);
});
