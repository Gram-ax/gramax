import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type ArticleParser from "@core/FileStructue/Article/ArticleParser";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import { countVisibleEntries } from "@ext/git/core/Diff/logic/utils/visibleDiffEntries";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type { DiffTree2TreeFile } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import RevisionDiffItemCreator from "@ext/git/core/GitDiffItemCreator/RevisionDiffItemCreator";
import RevisionDiffPresenter from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { countPublishChanges, findReferencedPathsInMarkdown } from "@ext/git/core/GitPublish/logic/countPublishChanges";
import { GitVersion } from "@ext/git/core/model/GitVersion";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

const diffFile = (path: string, status: FileStatus = FileStatus.modified, oldPath = path): DiffTree2TreeFile => ({
	path: new Path(path),
	oldPath: new Path(oldPath),
	status,
	added: 1,
	deleted: 0,
	isLfs: false,
	size: 10,
});

const makeArticle = (root: Path, repoPath: string, resources: string[] = []): Article => {
	const resourceManager = {
		resources: resources.map((res) => new Path(res)),
		getAbsolutePath: (p: Path) => root.join(p),
	};
	return {
		ref: { path: root.join(new Path(repoPath)), storageId: "1" },
		props: { order: 0 },
		getTitle: () => repoPath,
		parsedContent: {
			read: async (read: (content: unknown) => unknown) =>
				read({
					parsedContext: {
						getResourceManager: () => resourceManager,
						getLinkManager: () => ({ resources: [] }),
					},
				}),
		},
	} as unknown as Article;
};

type SetupOptions = {
	files?: DiffTree2TreeFile[];
	articles?: Record<string, string[]>;
	headContent?: Record<string, string>;
	dirEntries?: Record<string, string[]>;
	logos?: { logo?: string; logo_dark?: string };
	isBare?: boolean;
	diffError?: Error;
	conflictManifest?: { files: Record<string, unknown>; operations: Record<string, unknown> };
	state?: unknown;
	fileExists?: Set<string>;
	fileContent?: Record<string, string>;
};

const setup = (options: SetupOptions = {}) => {
	const root = new Path("workspace/catalog");
	const articleMap = new Map<string, Article>();
	for (const [repoPath, resources] of Object.entries(options.articles ?? {})) {
		const article = makeArticle(root, repoPath, resources);
		articleMap.set(article.ref.path.value, article);
	}

	const diff = options.diffError
		? jest.fn().mockRejectedValue(options.diffError)
		: jest.fn().mockResolvedValue({
				mergeBase: new GitVersion("head"),
				files: options.files ?? [],
			});

	const showFileContent = jest.fn(async (path: Path) => {
		const content = options.headContent?.[path.value];
		if (content === undefined) {
			throw Object.assign(new Error("not in HEAD"), { props: { errorCode: GitErrorCode.FileNotFoundError } });
		}
		return content;
	});

	const catalog = {
		basePath: root,
		props: options.logos ?? {},
		customProviders: {},
		getItemRefPath: (path: Path) => root.join(path),
		findItemByItemPath: (path: Path) => articleMap.get(path.value) ?? null,
		getRootCategoryRef: () => ({ path: root.join(new Path(".doc-root.yaml")), storageId: "1" }),
		getRepositoryRelativePath: (ref: { path: Path }) => root.subDirectory(ref.path) ?? ref.path,
		repo: {
			isBare: options.isBare ?? false,
			path: root,
			flushGitStaging: jest.fn().mockResolvedValue(undefined),
			conflictManifest: options.conflictManifest
				? { read: jest.fn().mockResolvedValue(options.conflictManifest) }
				: undefined,
			getState: options.state ? jest.fn().mockResolvedValue({ inner: options.state }) : undefined,
			fileProvider: {
				exists: jest.fn(async (path: Path) => options.fileExists?.has(path.value) ?? true),
				read: jest.fn(async (path: Path) => options.fileContent?.[path.value] ?? ""),
			},
			gvc: {
				diff,
				getHeadCommit: jest.fn().mockResolvedValue(new GitVersion("head")),
				showFileContent,
				showLastCommitContent: jest.fn(async (path: Path) => options.headContent?.[path.value] ?? ""),
			},
		},
	} as unknown as Catalog;

	const fs = {
		fp: {
			readdir: jest.fn(async (dir: Path) => options.dirEntries?.[dir.value] ?? []),
		},
	} as unknown as FileStructure;

	const articleParser = {
		parse: jest.fn().mockResolvedValue(undefined),
	} as unknown as ArticleParser;

	return { catalog, fs, articleParser, diff, showFileContent };
};

describe("countPublishChanges", () => {
	it("counts articles with owned resources, standalone files, and skips raw file inflation", async () => {
		const { catalog, fs, articleParser } = setup({
			files: [
				diffFile("docs/roles.md", FileStatus.modified),
				diffFile("docs/img1.png", FileStatus.new),
				diffFile("docs/img2.png", FileStatus.new),
				diffFile("docs/proposal.md", FileStatus.new),
				diffFile("prd/auto-complete.md", FileStatus.new),
				diffFile("prd/additional-roles-permission-warning.png", FileStatus.delete),
			],
			articles: {
				"docs/roles.md": ["docs/img1.png", "docs/img2.png"],
				"docs/proposal.md": [],
				"prd/auto-complete.md": [],
			},
		});

		await expect(countPublishChanges(catalog, articleParser, fs)).resolves.toEqual({
			simple: 4,
			extended: 6,
		});
	});

	it("folds owned .comments.yaml under its article and keeps unowned or deleted .comments.yaml visible", async () => {
		const { catalog, fs, articleParser } = setup({
			files: [
				diffFile("docs/guide.comments.yaml", FileStatus.modified),
				diffFile("docs/orphan.comments.yaml", FileStatus.delete),
				diffFile(".gitignore", FileStatus.modified),
			],
			articles: {
				"docs/guide.md": ["docs/guide.comments.yaml"],
			},
			dirEntries: {
				"workspace/catalog/docs": ["guide.md"],
			},
		});

		await expect(countPublishChanges(catalog, articleParser, fs)).resolves.toEqual({
			simple: 3,
			extended: 4,
		});
	});

	it("keeps a modified but unreferenced .comments.yaml as a standalone row", async () => {
		const { catalog, fs, articleParser } = setup({
			files: [diffFile("docs/guide.comments.yaml", FileStatus.modified)],
			articles: {
				"docs/guide.md": [],
			},
			dirEntries: {
				"workspace/catalog/docs": ["guide.md"],
			},
		});

		await expect(countPublishChanges(catalog, articleParser, fs)).resolves.toEqual({
			simple: 1,
			extended: 1,
		});
	});

	it("groups catalog settings and merge request service files into one row each in simple mode", async () => {
		const { catalog, fs, articleParser } = setup({
			files: [
				diffFile(".doc-root.yaml", FileStatus.modified),
				diffFile("logo.svg", FileStatus.new),
				diffFile(".gitattributes", FileStatus.modified),
				diffFile(".icons/check.svg", FileStatus.new),
				diffFile(".gramax/mr/open.yaml", FileStatus.new),
				diffFile(".gramax/mr/archive/old.yaml", FileStatus.new),
			],
			logos: { logo: "logo.svg" },
		});

		await expect(countPublishChanges(catalog, articleParser, fs)).resolves.toEqual({
			simple: 2,
			extended: 6,
		});
	});

	it("counts a renamed article as one object and does not parse articles when no resources changed", async () => {
		const { catalog, fs, articleParser } = setup({
			files: [diffFile("docs/new.md", FileStatus.rename, "docs/old.md")],
			articles: { "docs/new.md": [] },
		});

		await expect(countPublishChanges(catalog, articleParser, fs)).resolves.toEqual({
			simple: 1,
			extended: 1,
		});
		expect(articleParser.parse).not.toHaveBeenCalled();
	});

	it("folds deleted images and comments referenced in HEAD under their deleted or modified article", async () => {
		const { catalog, fs, articleParser } = setup({
			files: [
				diffFile("docs/removed.md", FileStatus.delete),
				diffFile("docs/removed-pic.png", FileStatus.delete),
				diffFile("docs/removed.comments.yaml", FileStatus.delete),
				diffFile("docs/edited.md", FileStatus.modified),
				diffFile("docs/dropped-from-edited.png", FileStatus.delete),
			],
			articles: {
				"docs/edited.md": [],
			},
			headContent: {
				"docs/removed.md": '![pic](./removed-pic.png)\n<comment id="1">hi</comment>',
				"docs/edited.md": "![old](./dropped-from-edited.png)",
			},
		});

		await expect(countPublishChanges(catalog, articleParser, fs)).resolves.toEqual({
			simple: 2,
			extended: 5,
		});
	});

	it("counts a shared resource once per owning article in extended mode and hides it in simple mode", async () => {
		const { catalog, fs, articleParser } = setup({
			files: [
				diffFile("docs/a.md", FileStatus.modified),
				diffFile("docs/b.md", FileStatus.modified),
				diffFile("docs/shared.png", FileStatus.new),
			],
			articles: {
				"docs/a.md": ["docs/shared.png"],
				"docs/b.md": ["docs/shared.png"],
			},
		});

		await expect(countPublishChanges(catalog, articleParser, fs)).resolves.toEqual({
			simple: 2,
			extended: 4,
		});
	});

	it("counts conflicts from manifest and state.json and ignores files resolved back to current", async () => {
		const { catalog, fs, articleParser } = setup({
			files: [diffFile("docs/clean.md", FileStatus.conflict)],
			articles: {
				"docs/clean.md": [],
				"docs/conflict.md": [],
			},
			headContent: {
				"docs/clean.md": "same content",
			},
			fileContent: {
				"workspace/catalog/docs/clean.md": "same content",
			},
			conflictManifest: {
				files: {},
				operations: {},
			},
			state: {
				value: "stashConflict",
				data: {
					conflictFiles: [{ path: "docs/conflict.md", status: "bothModified" }],
				},
			},
		});

		await expect(countPublishChanges(catalog, articleParser, fs)).resolves.toEqual({
			simple: 1,
			extended: 1,
		});
	});

	it("returns zero for bare repositories and vanished repositories", async () => {
		const bare = setup({ isBare: true });
		await expect(countPublishChanges(bare.catalog, bare.articleParser, bare.fs)).resolves.toEqual({
			simple: 0,
			extended: 0,
		});

		const goneError = Object.assign(new Error("gone"), {
			props: { errorCode: GitErrorCode.LocalRepositoryNotFoundError },
		});
		const gone = setup({ diffError: goneError });
		await expect(countPublishChanges(gone.catalog, gone.articleParser, gone.fs)).resolves.toEqual({
			simple: 0,
			extended: 0,
		});
	});

	it("treats ENOENT on readdir and missing HEAD blobs as absence, but rethrows unexpected failures", async () => {
		const missingDir = setup({
			files: [diffFile("gone/orphan.comments.yaml", FileStatus.modified)],
		});
		jest.mocked(missingDir.fs.fp.readdir).mockRejectedValueOnce(
			Object.assign(new Error("no such dir"), { code: "ENOENT" }),
		);
		await expect(countPublishChanges(missingDir.catalog, missingDir.articleParser, missingDir.fs)).resolves.toEqual(
			{ simple: 1, extended: 1 },
		);

		const deniedDir = setup({
			files: [diffFile("secret/orphan.comments.yaml", FileStatus.modified)],
		});
		jest.mocked(deniedDir.fs.fp.readdir).mockRejectedValueOnce(
			Object.assign(new Error("denied"), { code: "PermissionDenied" }),
		);
		await expect(countPublishChanges(deniedDir.catalog, deniedDir.articleParser, deniedDir.fs)).rejects.toThrow(
			"denied",
		);

		const badHeadRead = setup({
			files: [diffFile("docs/removed.md", FileStatus.delete), diffFile("docs/pic.png", FileStatus.delete)],
		});
		badHeadRead.showFileContent.mockRejectedValueOnce(
			Object.assign(new Error("git failure"), { props: { errorCode: GitErrorCode.HealthcheckFailed } }),
		);
		await expect(
			countPublishChanges(badHeadRead.catalog, badHeadRead.articleParser, badHeadRead.fs),
		).rejects.toThrow("git failure");
	});

	it("matches RevisionDiffItemCreator + RevisionDiffPresenter + countVisibleEntries in both modes", async () => {
		const { catalog, fs, articleParser } = setup({
			files: [
				diffFile("roles.md", FileStatus.modified),
				diffFile("img1.png", FileStatus.new),
				diffFile("img2.png", FileStatus.new),
				diffFile("roles.comments.yaml", FileStatus.modified),
				diffFile("only-comments.comments.yaml", FileStatus.modified),
				diffFile("orphan.comments.yaml", FileStatus.delete),
				diffFile("standalone.png", FileStatus.delete),
				diffFile(".doc-root.yaml", FileStatus.modified),
				diffFile("logo.svg", FileStatus.new),
			],
			articles: {
				"roles.md": ["img1.png", "img2.png", "roles.comments.yaml"],
				"only-comments.md": ["only-comments.comments.yaml"],
			},
			dirEntries: {
				"workspace/catalog": ["roles.md", "only-comments.md"],
			},
			logos: { logo: "logo.svg" },
		});
		const root = catalog.basePath;
		const navLinks: ItemLink[] = ["roles.md", "only-comments.md"].map((name) => ({
			type: ItemType.article,
			title: name,
			fileName: name,
			ref: { path: root.join(new Path(name)).value, storageId: "1" },
			pathname: `/catalog/${name}`,
			icon: "",
			isCurrentLink: false,
		}));
		Object.assign(catalog, {
			getPathname: async (article: Article) => `/catalog/${article.ref.path.nameWithExtension}`,
		});

		const creator = new RevisionDiffItemCreator(
			catalog,
			null,
			fs,
			articleParser,
			{ type: "index" },
			catalog,
			catalog,
		);
		const diffItems = await creator.getDiffItems();
		const diffTree = new RevisionDiffPresenter({
			oldRoot: root.value,
			newRoot: root.value,
			oldItems: navLinks,
			newItems: navLinks,
			diffItems,
		}).present();

		const fastCounts = await countPublishChanges(catalog, articleParser, fs);

		expect(fastCounts).toEqual({
			simple: countVisibleEntries(diffTree.data, false),
			extended: countVisibleEntries(diffTree.data, true),
		});
		expect(fastCounts).toEqual({ simple: 5, extended: 10 });
	});
});

describe("findReferencedPathsInMarkdown", () => {
	it("matches relative, parent, diagram, URL-encoded paths and comment wrappers without partial-name collisions", () => {
		const markdown = [
			"![a](./img.png)",
			"![b](../shared/pic%201.png)",
			"[drawio:./diag.svg:Diagram]",
			"![other](./sub/other.png)",
			"![prefixed](./my-img.png)",
			"![backup](./img.png.bak)",
			"[comment:1]text[/comment]",
		].join("\n");

		const matched = findReferencedPathsInMarkdown(markdown, "docs/sub/article.md", [
			"docs/sub/img.png",
			"docs/shared/pic 1.png",
			"docs/sub/diag.svg",
			"docs/sub/other.png",
			"docs/sub/article.comments.yaml",
			"docs/sub/unrelated.png",
		]);

		expect(matched).toEqual([
			"docs/sub/img.png",
			"docs/shared/pic 1.png",
			"docs/sub/diag.svg",
			"docs/sub/article.comments.yaml",
		]);
	});
});
