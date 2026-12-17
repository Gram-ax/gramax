import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import GitMergeStatus from "@ext/git/actions/MergeConflictHandler/model/GitMergeStatus";
import {
	getStateConflictFiles,
	getStateConflictPaths,
	readOpenConflictPaths,
} from "@ext/git/core/GitConflict/logic/openConflictPaths";
import type { RepositoryState } from "@ext/git/core/Repository/state/RepositoryState";
import fs from "fs/promises";
import os from "os";
import path from "path";

describe("openConflictPaths", () => {
	test("extracts conflict files and paths only from conflict states", () => {
		const mergeState: RepositoryState = {
			value: "mergeConflict",
			data: {
				conflictFiles: [
					{ path: "a.md", status: GitMergeStatus.BothModified },
					{ path: "img.png", status: GitMergeStatus.BothAdded },
				],
				deleteAfterMerge: false,
				reverseMerge: false,
				squash: false,
				theirs: "main",
			},
		};
		expect(getStateConflictFiles(mergeState).map((f) => f.path)).toEqual(["a.md", "img.png"]);
		expect([...getStateConflictPaths(mergeState)]).toEqual(["a.md", "img.png"]);
		expect(getStateConflictFiles({ value: "default", data: null })).toEqual([]);
		expect(getStateConflictPaths(undefined).size).toBe(0);
	});

	test("reads open conflict paths from both state.json and conflicts.json on disk", async () => {
		const root = await fs.mkdtemp(path.join(os.tmpdir(), "open-conflict-paths-"));
		try {
			const fp = new DiskFileProvider(new Path(root));
			await fp.write(
				new Path(".git/gramax/state.json"),
				JSON.stringify({
					value: "stashConflict",
					data: {
						conflictFiles: [{ path: "fallback.md", status: GitMergeStatus.DeletedByUs }],
						stashHash: "abc",
						commitHeadBefore: "def",
						reverseMerge: true,
					},
				}),
			);
			await fp.write(
				new Path(".git/gramax/conflicts.json"),
				JSON.stringify({
					version: 1,
					operations: {},
					moves: {},
					files: {
						"open.md": {
							path: "open.md",
							operationId: "op1",
							base: null,
							mineFallback: null,
							incoming: { oid: "inc1", path: "open.md" },
							incomingCommit: { oid: "c1", authorName: "A", authorEmail: "a@b", timestamp: 1 },
							unresolvedCount: 1,
							properties: [],
						},
						"settled.md": {
							path: "settled.md",
							operationId: "op1",
							base: null,
							mineFallback: null,
							incoming: { oid: "inc2", path: "settled.md" },
							incomingCommit: { oid: "c1", authorName: "A", authorEmail: "a@b", timestamp: 1 },
							unresolvedCount: 0,
							deleteOnFinish: true,
							properties: [],
						},
					},
				}),
			);

			const open = await readOpenConflictPaths(fp, Path.empty);
			expect([...open].sort()).toEqual(["fallback.md", "open.md"]);
		} finally {
			await fs.rm(root, { recursive: true, force: true });
		}
	});
});
