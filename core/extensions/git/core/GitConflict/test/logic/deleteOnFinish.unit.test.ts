import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import finalizeConflictOperation from "@ext/git/core/GitConflict/logic/finalizeConflictOperation";
import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";

const root = new Path("repo");

const memoryFileProvider = () => {
	const files = new Map<string, string>();
	return {
		files,
		fp: {
			delete: async (file: Path) => void files.delete(file.value),
			exists: async (file: Path) => files.has(file.value),
			move: async (from: Path, to: Path) => {
				files.set(to.value, files.get(from.value)!);
				files.delete(from.value);
			},
			readdir: async (directory: Path) => {
				const prefix = `${directory.value}/`;
				return [...files.keys()]
					.filter((file) => file.startsWith(prefix))
					.map((file) => file.slice(prefix.length));
			},
			read: async (file: Path) => {
				const content = files.get(file.value);
				if (content !== undefined) return content;
				throw Object.assign(new Error("not found"), { code: "NotFound" });
			},
			write: async (file: Path, content: string | Buffer) => void files.set(file.value, content.toString()),
		} as FileProvider,
	};
};

const record = (overrides: Partial<ArticleConflictRecord> = {}): ArticleConflictRecord => ({
	base: { oid: "base", path: "article.md" },
	incoming: null,
	incomingCommit: { authorEmail: "a@b", authorName: "Author", oid: "commit", timestamp: 0 },
	mineFallback: { oid: "mine", path: "article.md" },
	operationId: "operation",
	path: "article.md",
	properties: [],
	unresolvedCount: 1,
	...overrides,
});

const operation = {
	branchNameBefore: null,
	commitHeadBefore: null,
	deleteAfterMerge: false,
	incomingParentOid: "oid",
	isMergeRequest: false,
	kind: "stash" as const,
	oursBranch: "master",
	squash: false,
	stashOids: [],
	theirsBranch: "",
};

describe("an article the reader agreed to let go", () => {
	test("leaves the catalog when the operation is finished", async () => {
		const { files, fp } = memoryFileProvider();
		files.set("repo/article.md", "My version");
		const manifest = new ConflictManifestProvider(root, fp);
		await manifest.saveConflict(record());
		await manifest.saveOperation("operation", operation);
		await manifest.apply({ deletions: [{ letGo: true, path: "article.md" }] });
		const add = jest.fn();
		const repo = {
			conflictManifest: manifest,
			fileProvider: fp,
			gvc: { add },
			path: root,
			resetCachedStatus: jest.fn(),
			noteSettledByConflicts: jest.fn(),
		} as never;

		expect(await finalizeConflictOperation(repo, null)).toBe(true);

		expect(files.has("repo/article.md")).toBe(false);
		expect(add).toHaveBeenCalledWith([new Path("article.md")], true);
		expect((await manifest.read()).files).toEqual({});
	});

	test("holds the operation open while the decision is not made", async () => {
		const { fp } = memoryFileProvider();
		const manifest = new ConflictManifestProvider(root, fp);
		await manifest.saveConflict(record());
		await manifest.saveOperation("operation", operation);
		const repo = {
			conflictManifest: manifest,
			fileProvider: fp,
			gvc: { add: jest.fn() },
			path: root,
			resetCachedStatus: jest.fn(),
			noteSettledByConflicts: jest.fn(),
		} as never;

		expect(await finalizeConflictOperation(repo, null)).toBe(false);
	});
});
