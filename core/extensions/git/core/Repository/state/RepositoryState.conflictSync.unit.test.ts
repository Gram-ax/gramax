import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import GitMergeStatus from "@ext/git/actions/MergeConflictHandler/model/GitMergeStatus";
import ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import type Repository from "@ext/git/core/Repository/Repository";
import RepositoryStateProvider from "@ext/git/core/Repository/state/RepositoryState";
import fs from "fs/promises";
import os from "os";
import path from "path";

const incomingCommit = {
	authorEmail: "author@example.com",
	authorName: "Author",
	oid: "commit-1",
	timestamp: 1_789_718_400,
};

describe("RepositoryStateProvider unified conflict manifest contract", () => {
	let root: string;
	let fp: DiskFileProvider;
	let manifest: ConflictManifestProvider;
	let deleteStash: jest.Mock;
	let add: jest.Mock;
	let resetCachedStatus: jest.Mock;
	let stateProvider: RepositoryStateProvider;

	beforeEach(async () => {
		root = await fs.mkdtemp(path.join(os.tmpdir(), "gx-state-sync-"));
		fp = new DiskFileProvider(new Path(root));
		manifest = new ConflictManifestProvider(Path.empty, fp);
		deleteStash = jest.fn().mockResolvedValue(undefined);
		add = jest.fn().mockResolvedValue(undefined);
		resetCachedStatus = jest.fn();
		const repo = {
			conflictManifest: manifest,
			fileProvider: fp,
			gvc: {
				add,
				deleteStash,
				getCurrentBranchName: jest.fn().mockResolvedValue("main"),
			},
			noteSettledByConflicts: jest.fn(),
			path: Path.empty,
			resetCachedStatus,
		} as unknown as Repository;
		stateProvider = new RepositoryStateProvider(repo, Path.empty, fp);
	});

	afterEach(async () => {
		await fs.rm(root, { recursive: true, force: true });
	});

	test("saveState syncs file conflicts into conflicts.json and resetState clears only file conflicts", async () => {
		await manifest.saveConflict({
			base: { oid: "b1", path: "inline.md" },
			incoming: { oid: "i1", path: "inline.md" },
			incomingCommit,
			mineFallback: { oid: "m1", path: "inline.md" },
			operationId: "op-inline",
			path: "inline.md",
			properties: [],
			unresolvedCount: 1,
		});

		await stateProvider.saveState({
			value: "stashConflict",
			data: {
				commitHeadBefore: "head-1",
				conflictFiles: [
					{
						base: { oid: "b2", path: "binary.png" },
						incoming: { oid: "i2", path: "binary.png" },
						incomingCommit,
						mineFallback: { oid: "m2", path: "binary.png" },
						path: "binary.png",
						status: GitMergeStatus.BothModified,
					},
				],
				reverseMerge: true,
				stashHash: "stash-1",
			},
		});

		const afterSave = await manifest.read();
		expect(afterSave.files["inline.md"].kind).toBeUndefined();
		expect(afterSave.files["binary.png"]).toMatchObject({
			kind: "file",
			path: "binary.png",
			unresolvedCount: 1,
		});

		await stateProvider.resetState();

		const afterReset = await manifest.read();
		expect(afterReset.files["inline.md"]).toBeDefined();
		expect(afterReset.files["binary.png"]).toBeUndefined();
	});

	test("discardConflicts clears partial and final conflicts from both state.json and conflicts.json", async () => {
		await stateProvider.saveState({
			value: "stashConflict",
			data: {
				commitHeadBefore: "head-1",
				conflictFiles: [
					{ incomingCommit, path: "first.bin", status: GitMergeStatus.BothModified },
					{ incomingCommit, path: "second.bin", status: GitMergeStatus.BothModified },
				],
				reverseMerge: true,
				stashHash: "stash-1",
			},
		});

		await stateProvider.discardConflicts([new Path("first.bin")]);

		expect(await stateProvider.getState()).toMatchObject({
			value: "stashConflict",
			data: { conflictFiles: [{ path: "second.bin" }] },
		});
		expect(Object.keys((await manifest.read()).files)).toEqual(["second.bin"]);
		expect(deleteStash).not.toHaveBeenCalled();

		await stateProvider.discardConflicts([new Path("second.bin")]);

		expect(await stateProvider.getState()).toEqual({ value: "default" });
		expect((await manifest.read()).files).toEqual({});
		expect(deleteStash).toHaveBeenCalledTimes(1);
		expect(resetCachedStatus).toHaveBeenCalled();
	});

	test("discardConflicts defers stash operation when inline article conflicts remain after discarding state conflicts", async () => {
		await manifest.saveConflict({
			base: { oid: "b1", path: "inline.md" },
			incoming: { oid: "i1", path: "inline.md" },
			incomingCommit,
			mineFallback: { oid: "m1", path: "inline.md" },
			operationId: "op-inline",
			path: "inline.md",
			properties: [],
			unresolvedCount: 1,
		});
		await stateProvider.saveState({
			value: "stashConflict",
			data: {
				commitHeadBefore: "head-1",
				conflictFiles: [{ incomingCommit, path: "fallback.md", status: GitMergeStatus.DeletedByUs }],
				reverseMerge: true,
				stashHash: "stash-1",
			},
		});

		await stateProvider.discardConflicts([new Path("fallback.md")]);

		expect(await stateProvider.getState()).toEqual({ value: "default" });
		const currentManifest = await manifest.read();
		expect(Object.keys(currentManifest.files)).toEqual(["inline.md"]);
		expect(currentManifest.operations["op-inline"]).toMatchObject({
			kind: "stash",
			stashOids: ["stash-1"],
		});
		expect(deleteStash).not.toHaveBeenCalled();
	});
});
