import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type ArticleParser from "@core/FileStructue/Article/ArticleParser";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { DiffTree2TreeFile } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import {
	findCommentOwnerArticle,
	getArticleResourcePaths,
	resourceUsageKey,
} from "@ext/git/core/GitDiffItemCreator/articleResourceUsage";
import { isMarkdownDiffPath, partitionDiffFiles } from "@ext/git/core/GitDiffItemCreator/partitionDiffFiles";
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

const makeArticle = (
	root: Path,
	repoPath: string,
	{ resources = [] as string[], links = [] as string[] } = {},
): Article => {
	const resourceManager = {
		resources: resources.map((res) => new Path(res)),
		getAbsolutePath: (p: Path) => root.join(p),
	};
	return {
		ref: { path: root.join(new Path(repoPath)), storageId: "1" },
		parsedContent: {
			read: async <T>(fn: (content: unknown) => T) =>
				fn({
					parsedContext: {
						getResourceManager: () => resourceManager,
						getLinkManager: () => ({ resources: links.map((res) => new Path(res)) }),
					},
				}),
		},
	} as unknown as Article;
};

describe("partitionDiffFiles", () => {
	it("splits markdown paths from resources", () => {
		const files = [
			diffFile("docs/guide.md"),
			diffFile("docs/pic.png"),
			diffFile("docs/guide.comments.yaml"),
			diffFile(".doc-root.yaml"),
		];

		expect(isMarkdownDiffPath(new Path("docs/guide.md"))).toBe(true);
		expect(isMarkdownDiffPath(new Path("docs/guide.md.bak"))).toBe(false);

		const { items, resources } = partitionDiffFiles(files);
		expect(items.map((f) => f.path.value)).toEqual(["docs/guide.md"]);
		expect(resources.map((f) => f.path.value)).toEqual([
			"docs/pic.png",
			"docs/guide.comments.yaml",
			".doc-root.yaml",
		]);
	});
});

describe("articleResourceUsage", () => {
	const root = new Path("workspace/catalog");

	it("collects catalog-relative paths from both resource and link managers", async () => {
		const article = makeArticle(root, "docs/guide.md", {
			resources: ["docs/pic.png"],
			links: ["docs/spec.pdf"],
		});
		const catalog = { basePath: root } as unknown as ReadonlyCatalog;

		await expect(getArticleResourcePaths(article, catalog)).resolves.toEqual(["docs/pic.png", "docs/spec.pdf"]);
	});

	it("matches NFC and NFD comment paths to their owning article", async () => {
		const nfdComment = "docs/\u0438\u0306.comments.yaml";
		const nfcComment = "docs/\u0439.comments.yaml";
		const nfcArticlePath = "docs/\u0439.md";
		const article = makeArticle(root, nfcArticlePath, { resources: [nfdComment] });
		const catalog = {
			basePath: root,
			customProviders: {},
			getItemRefPath: (path: Path) => root.join(path),
			findItemByItemPath: (path: Path) => (path.value === article.ref.path.value ? article : null),
		} as unknown as ReadonlyCatalog;
		const fp = { readdir: jest.fn(async () => ["\u0439.md"]) } as never;
		const articleParser = { parse: jest.fn(async () => undefined) } as unknown as ArticleParser;

		expect(resourceUsageKey(nfdComment)).toBe(resourceUsageKey(nfcComment));
		const owner = await findCommentOwnerArticle({
			commentPath: new Path(nfcComment),
			status: FileStatus.modified,
			catalog,
			fp,
			articleParser,
		});

		expect(owner).toEqual({ article, articlePath: nfcArticlePath });
	});

	it("returns null on ENOENT or parse failure and rethrows unexpected readdir errors", async () => {
		const article = makeArticle(root, "docs/guide.md", { resources: ["docs/guide.comments.yaml"] });
		const catalog = {
			basePath: root,
			customProviders: {},
			getItemRefPath: (path: Path) => root.join(path),
			findItemByItemPath: () => article,
		} as unknown as ReadonlyCatalog;

		const missingFp = {
			readdir: jest.fn().mockRejectedValue(Object.assign(new Error("missing"), { code: "ENOENT" })),
		} as never;
		await expect(
			findCommentOwnerArticle({
				commentPath: new Path("docs/guide.comments.yaml"),
				status: FileStatus.modified,
				catalog,
				fp: missingFp,
				articleParser: { parse: jest.fn() } as unknown as ArticleParser,
			}),
		).resolves.toBeNull();

		const failingParser = {
			parse: jest.fn().mockRejectedValue(new Error("broken md")),
		} as unknown as ArticleParser;
		await expect(
			findCommentOwnerArticle({
				commentPath: new Path("docs/guide.comments.yaml"),
				status: FileStatus.modified,
				catalog,
				fp: { readdir: jest.fn(async () => ["guide.md"]) } as never,
				articleParser: failingParser,
			}),
		).resolves.toBeNull();

		const deniedFp = {
			readdir: jest.fn().mockRejectedValue(Object.assign(new Error("denied"), { code: "PermissionDenied" })),
		} as never;
		await expect(
			findCommentOwnerArticle({
				commentPath: new Path("docs/guide.comments.yaml"),
				status: FileStatus.modified,
				catalog,
				fp: deniedFp,
				articleParser: { parse: jest.fn() } as unknown as ArticleParser,
			}),
		).rejects.toThrow("denied");
	});
});
