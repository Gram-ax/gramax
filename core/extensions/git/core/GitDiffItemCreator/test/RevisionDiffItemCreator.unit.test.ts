import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type {
	DiffCompareOptions,
	DiffTree2TreeFile,
	DiffTree2TreeInfo,
} from "@ext/git/core/GitCommands/model/GitCommandsModel";
import RevisionDiffItemCreator from "@ext/git/core/GitDiffItemCreator/RevisionDiffItemCreator";
import type { DiffItem, DiffResource } from "@ext/VersionControl/model/Diff";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

class TestRevisionDiffItemCreator extends RevisionDiffItemCreator {
	assignResources(resources: DiffTree2TreeFile[], diffItems: DiffItem[]): Promise<DiffResource[]> {
		return this._assignResourcesToItems(resources, diffItems);
	}

	getDiffFiles(): Promise<DiffTree2TreeInfo> {
		return this._getDiffFiles();
	}
}

const createCreator = (resource = "1.comments.yaml") => {
	const article = {
		ref: { path: new Path("1.md") },
		type: ItemType.article,
		props: { order: 1 },
		getTitle: () => "1",
		parsedContent: {
			read: async <T>(fn: (p: unknown) => T) =>
				fn({
					parsedContext: {
						getResourceManager: () => ({
							resources: [new Path(resource)],
							getAbsolutePath: (path: Path) => path,
						}),
						getLinkManager: () => ({ resources: [] }),
					},
				}),
		},
	};

	const catalog = {
		basePath: new Path(""),
		customProviders: {},
		repo: { gvc: null },
		getItemRefPath: (path: Path) => path,
		findItemByItemPath: () => article,
		findItemByItemRef: () => article,
		getPathname: async () => "catalog/1",
		getRepositoryRelativePath: () => new Path("1.md"),
	};

	const fs = {
		fp: {
			readdir: async () => ["1.md", resource],
			getItemRef: (path: Path) => ({ path }),
		},
	};

	const articleParser = { parse: async () => {} };

	return new TestRevisionDiffItemCreator(
		catalog as never,
		null,
		fs as never,
		articleParser as never,
		{ type: "tree", old: "old", new: "new" } as never,
		catalog as never,
		catalog as never,
	);
};

const commentsFile = (name = "1.comments.yaml"): DiffTree2TreeFile => ({
	path: new Path(name),
	oldPath: new Path(name),
	status: FileStatus.modified,
	added: 1,
	deleted: 0,
	isLfs: false,
	size: 10,
});

describe("RevisionDiffItemCreator", () => {
	test("статья, у которой изменился только файл комментариев, сама не помечается изменённой", async () => {
		const creator = createCreator();
		const diffItems: DiffItem[] = [];

		const unassigned = await creator.assignResources([commentsFile()], diffItems);

		expect(unassigned).toEqual([]);
		expect(diffItems).toHaveLength(1);
		expect(diffItems[0].filePath.path).toBe("1.md");
		expect(diffItems[0].resources.map((r) => r.filePath.path)).toEqual(["1.comments.yaml"]);
		expect(diffItems[0].resources[0].isChanged).toBe(true);
		expect(diffItems[0].isChanged).toBe(false);
	});

	test("attaches a resource to its article when git holds the name composed and the link decomposed", async () => {
		// «й» as «и» + U+0306 (NFD) in the link, as one code point (NFC) in the git tree
		const creator = createCreator("\u0438\u0306.docx");
		const article = {
			filePath: { path: "1.md", oldPath: "1.md" },
			logicPath: "catalog/1",
			resources: [],
		} as unknown as DiffItem;
		const diffItems: DiffItem[] = [article];

		const unassigned = await creator.assignResources([commentsFile("\u0439.docx")], diffItems);

		expect(unassigned).toEqual([]);
		expect(article.resources.map((r) => r.filePath.path)).toEqual(["\u0439.docx"]);
	});

	describe("state.json conflicts in _getDiffFiles", () => {
		const createDiffCreator = (
			compareOptions: DiffCompareOptions,
			diffFiles: DiffTree2TreeFile[],
			stateConflictPaths: string[],
			manifestFiles: Record<string, unknown> = {},
		) => {
			const getState = jest.fn(async () => ({
				inner: {
					value: "stashConflict",
					data: { conflictFiles: stateConflictPaths.map((path) => ({ path, status: "bothModified" })) },
				},
			}));
			const catalog = {
				basePath: new Path(""),
				customProviders: {},
				repo: {
					conflictManifest: { read: async () => ({ files: manifestFiles, operations: {} }) },
					fileProvider: { read: async () => "plain\n" },
					getState,
					gvc: { diff: async () => ({ files: diffFiles, mergeBase: "head" }) },
					path: new Path(""),
				},
			};
			const creator = new TestRevisionDiffItemCreator(
				catalog as never,
				null,
				{ fp: {} } as never,
				{ parse: async () => {} } as never,
				compareOptions,
				catalog as never,
				catalog as never,
			);
			return { creator, getState };
		};

		test("marks listed files and appends missing state conflicts for working-copy diffs", async () => {
			const listed: DiffTree2TreeFile = {
				added: 1,
				deleted: 0,
				isLfs: false,
				oldPath: new Path("listed.md"),
				path: new Path("listed.md"),
				size: 10,
				status: FileStatus.modified,
			};
			const { creator } = createDiffCreator(
				{ type: "workdir" },
				[listed],
				["listed.md", "missing.md", "let-go.md"],
				{ "let-go.md": { deleteOnFinish: true, path: "let-go.md", properties: [], unresolvedCount: 0 } },
			);

			const result = await creator.getDiffFiles();

			expect(result.files.map((file) => ({ path: file.path.value, status: file.status }))).toEqual([
				{ path: "listed.md", status: FileStatus.conflict },
				{ path: "missing.md", status: FileStatus.conflict },
			]);
		});

		test("never reads or injects state.json conflicts into tree diffs", async () => {
			const listed: DiffTree2TreeFile = {
				added: 1,
				deleted: 0,
				isLfs: false,
				oldPath: new Path("listed.md"),
				path: new Path("listed.md"),
				size: 10,
				status: FileStatus.modified,
			};
			const { creator, getState } = createDiffCreator(
				{ new: "new-oid", old: "old-oid", type: "tree" },
				[listed],
				["listed.md", "missing.md"],
			);

			const result = await creator.getDiffFiles();

			expect(getState).not.toHaveBeenCalled();
			expect(result.files.map((file) => ({ path: file.path.value, status: file.status }))).toEqual([
				{ path: "listed.md", status: FileStatus.modified },
			]);
		});
	});
});
