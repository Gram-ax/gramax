import Path from "@core/FileProvider/Path/Path";
import type { DiffTree2TreeFile } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import resolveDiffConflictFiles from "@ext/git/core/GitDiffItemCreator/resolveDiffConflictFiles";
import type Repository from "@ext/git/core/Repository/Repository";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

const diffFile = (path: string, status: FileStatus = FileStatus.modified): DiffTree2TreeFile => ({
	path: new Path(path),
	oldPath: new Path(path),
	status,
	added: 1,
	deleted: 0,
	isLfs: false,
	size: 10,
});

describe("resolveDiffConflictFiles", () => {
	it("returns raw files unchanged when repository has no conflict sources", async () => {
		const raw = [diffFile("docs/a.md")];
		await expect(resolveDiffConflictFiles(undefined, raw, true)).resolves.toBe(raw);
		await expect(resolveDiffConflictFiles({} as Repository, raw, true)).resolves.toBe(raw);
	});

	it("filters files settled back to current and appends missing working-copy conflicts", async () => {
		const repo = {
			path: new Path("workspace/catalog"),
			conflictManifest: {
				read: jest.fn(async () => ({
					files: {
						"docs/manifest-only.png": {
							kind: "file",
							path: "docs/manifest-only.png",
							properties: [],
							unresolvedCount: 1,
						},
						"docs/let-go.md": {
							path: "docs/let-go.md",
							deleteOnFinish: true,
							properties: [],
							unresolvedCount: 0,
						},
					},
					operations: {},
				})),
			},
			getState: jest.fn(async () => ({
				inner: {
					value: "stashConflict",
					data: {
						conflictFiles: [
							{ path: "docs/state-only.md", status: "bothModified" },
							{ path: "docs/let-go.md", status: "bothModified" },
						],
					},
				},
			})),
			fileProvider: {
				read: jest.fn(async () => "same content"),
			},
			gvc: {
				showLastCommitContent: jest.fn(async () => "same content"),
			},
		} as unknown as Repository;

		const resolved = await resolveDiffConflictFiles(repo, [diffFile("docs/clean.md", FileStatus.conflict)], true);

		expect(resolved.map((file) => ({ path: file.path.value, status: file.status }))).toEqual([
			{ path: "docs/manifest-only.png", status: FileStatus.conflict },
			{ path: "docs/state-only.md", status: FileStatus.conflict },
		]);
	});

	it("does not read state.json or inject missing conflicts for tree diffs", async () => {
		const getState = jest.fn();
		const repo = {
			path: new Path("workspace/catalog"),
			conflictManifest: {
				read: jest.fn(async () => ({
					files: {
						"docs/manifest-only.png": {
							kind: "file",
							path: "docs/manifest-only.png",
							properties: [],
							unresolvedCount: 1,
						},
					},
					operations: {},
				})),
			},
			getState,
			fileProvider: { read: jest.fn(async () => "plain\n") },
		} as unknown as Repository;

		const resolved = await resolveDiffConflictFiles(repo, [diffFile("docs/a.md")], false);

		expect(getState).not.toHaveBeenCalled();
		expect(resolved.map((file) => ({ path: file.path.value, status: file.status }))).toEqual([
			{ path: "docs/a.md", status: FileStatus.modified },
		]);
	});
});
