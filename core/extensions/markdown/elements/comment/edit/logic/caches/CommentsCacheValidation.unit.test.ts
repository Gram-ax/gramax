import "@core/utils/asyncUtils";
import { articleDependency, type Dependency, fileDependency } from "@core/ContentCache/Dependency";
import { createEventEmitter } from "@core/Event/EventEmitter";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { FileMark } from "@core/FileStructue/backend/FileStructureBackend";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { XxHash } from "@core/Hash/Hasher";
import type CommentProvider from "@ext/markdown/elements/comment/edit/logic/CommentProvider";
import CommentsCountCache from "./CommentsCountCache";
import { CommentsSearchCache } from "./CommentsSearchCache";

beforeAll(() => XxHash.init());

const TEXT = "article text";
const COMMENTS = "c1: {}\n";

/** An article as the scan left it: `signature` of its file, `commentsFile` as the listing saw it. */
interface Scanned {
	text?: string;
	signature?: string;
	commentsFile?: FileMark | null;
	/** The comments file on disk; none when absent. */
	comments?: string;
}

const commentsPathOf = (path: string) => path.replace(/\.md$/, ".comments.yaml");

const createDependencies = (articles: Record<string, Scanned>, entries: Record<string, Dependency[] | undefined>) => {
	const getContent = jest.fn(async (path: string) => articles[path].text ?? TEXT);
	const items = new Map(
		Object.entries(articles).map(([path, scanned]) => {
			const item = {
				ref: { path: new Path(path) },
				props: {},
				diskSignature: scanned.signature,
				commentsFile: scanned.commentsFile,
				getContent: () => getContent(path),
				diskSignatureOf: (text: string) => (text === (scanned.text ?? TEXT) ? scanned.signature : undefined),
			};
			return [path, item as unknown as Article];
		}),
	);
	const catalog = {
		name: "notes",
		events: createEventEmitter(),
		repo: { events: createEventEmitter() },
		findItemByItemPath: (path: Path) => items.get(path.value) ?? null,
	} as unknown as Catalog;
	const stored = Object.fromEntries(
		Object.entries(entries).map(([path, dependencies]) => [path, { comments: [], dependencies }]),
	);
	const comments = (path: Path) =>
		Object.entries(articles).find(([article]) => commentsPathOf(article) === path.value)?.[1].comments;
	const fp = {
		rootPath: new Path("/workspace"),
		exists: jest.fn(async (path: Path) => path.value.endsWith(".json") || comments(path) !== undefined),
		read: jest.fn(async (path: Path) => (path.value.endsWith(".json") ? JSON.stringify(stored) : comments(path))),
		write: jest.fn(async () => undefined),
	} as unknown as FileProvider;
	const commentProvider = {
		getFilePath: (path: Path) => new Path([path.parentDirectoryPath.toString(), `${path.name}.comments.yaml`]),
	} as unknown as CommentProvider;
	const commentReads = () =>
		jest.mocked(fp.read).mock.calls.filter(([path]) => path.value.endsWith(".comments.yaml")).length;
	const saved = () => {
		const calls = jest.mocked(fp.write).mock.calls as unknown as [Path, string][];
		return calls.length ? JSON.parse(calls[calls.length - 1][1]) : undefined;
	};

	return { catalog, commentProvider, fp, getContent, commentReads, saved };
};

/** The sources an entry was made from, as the cache records them after a read. */
const madeFrom = (
	path: string,
	comments: string | null,
	commentsSignature?: string,
	signature = "s1",
): Dependency[] => [
	articleDependency(
		{ ref: { path: new Path(path) }, props: {}, diskSignatureOf: () => signature } as unknown as Article,
		TEXT,
	),
	{
		...fileDependency(new Path(commentsPathOf(path)), comments),
		...(commentsSignature && { signature: commentsSignature }),
	},
];

const caches = [
	[
		"count",
		(deps: ReturnType<typeof createDependencies>) =>
			new CommentsCountCache(deps.fp, deps.catalog, deps.commentProvider).getCommentsCache(),
	],
	[
		"search",
		(deps: ReturnType<typeof createDependencies>) =>
			new CommentsSearchCache(deps.fp, deps.catalog, deps.commentProvider).getSearchCache(),
	],
] as const;

describe.each(caches)("loading the %s cache of comments", (_name, load) => {
	test("reads nothing while the scan vouches for every article and comments file", async () => {
		const deps = createDependencies(
			{
				"docs/a.md": { signature: "s1", commentsFile: null },
				"docs/b.md": { signature: "s1", commentsFile: { signature: "c1" }, comments: COMMENTS },
			},
			{ "docs/a.md": madeFrom("docs/a.md", null), "docs/b.md": madeFrom("docs/b.md", COMMENTS, "c1") },
		);

		const cache = await load(deps);

		expect([...cache.keys()]).toEqual(["docs/a.md", "docs/b.md"]);
		expect(deps.getContent).not.toHaveBeenCalled();
		expect(deps.commentReads()).toBe(0);
		expect(jest.mocked(deps.fp.exists).mock.calls.filter(([path]) => path.value.endsWith(".yaml"))).toEqual([]);
	});

	test("drops an entry whose comments file appeared since it was saved", async () => {
		const deps = createDependencies(
			{ "docs/a.md": { signature: "s1", commentsFile: { signature: "c1" }, comments: COMMENTS } },
			{ "docs/a.md": madeFrom("docs/a.md", null) },
		);

		expect((await load(deps)).size).toBe(0);
	});

	test("drops an entry whose article changed since it was saved", async () => {
		const deps = createDependencies(
			{ "docs/a.md": { text: "edited", signature: "s2", commentsFile: null } },
			{ "docs/a.md": madeFrom("docs/a.md", null) },
		);

		expect((await load(deps)).size).toBe(0);
		expect(deps.getContent).toHaveBeenCalledTimes(1);
	});

	test("drops an entry saved by a version that checked comments by a hash", async () => {
		const deps = createDependencies(
			{ "docs/a.md": { signature: "s1", commentsFile: null } },
			{ "docs/a.md": undefined },
		);

		expect((await load(deps)).size).toBe(0);
	});

	test("reads the comments file the scan did not tell about, and keeps an entry it matches", async () => {
		const deps = createDependencies(
			{ "docs/a.md": { signature: "s1", comments: COMMENTS } },
			{ "docs/a.md": madeFrom("docs/a.md", COMMENTS) },
		);

		expect((await load(deps)).size).toBe(1);
		expect(deps.commentReads()).toBe(1);
	});

	test("takes the scan's signature of a comments file read anew, so that the next load reads nothing", async () => {
		const deps = createDependencies(
			{ "docs/a.md": { signature: "s1", commentsFile: { signature: "c2" }, comments: COMMENTS } },
			{ "docs/a.md": madeFrom("docs/a.md", COMMENTS, "c1") },
		);

		expect((await load(deps)).size).toBe(1);
		expect(deps.saved()["docs/a.md"].dependencies[1].signature).toBe("c2");
	});
});

describe("updating the comment caches after one article changed", () => {
	const articles: Record<string, Scanned> = {
		"docs/a.md": { signature: "s1", commentsFile: null },
		"docs/b.md": { signature: "s1", commentsFile: null },
		"docs/new.md": { signature: "s1", commentsFile: null },
	};
	const entries = () => ({ "docs/a.md": madeFrom("docs/a.md", null), "docs/b.md": madeFrom("docs/b.md", null) });

	test("the count cache reads only the article it does not hold", async () => {
		const deps = createDependencies(articles, entries());
		const cache = new CommentsCountCache(deps.fp, deps.catalog, deps.commentProvider);
		await cache.getCommentsCache();

		await cache.updateCatalog({
			"docs/a.md": new Map(),
			"docs/b.md": new Map(),
			"docs/new.md": new Map(),
		});

		expect(deps.getContent.mock.calls).toEqual([["docs/new.md"]]);
		expect([...(await cache.getCommentsCache()).keys()]).toEqual(["docs/a.md", "docs/b.md", "docs/new.md"]);
	});

	test("the search cache reads the comments of only the article it does not hold", async () => {
		const deps = createDependencies(articles, entries());
		const cache = new CommentsSearchCache(deps.fp, deps.catalog, deps.commentProvider);
		const readComments = jest.fn(async (_path: Path) => ({}));

		await cache.updateCatalogFromFiles(
			{ "docs/a.md": new Map(), "docs/b.md": new Map(), "docs/new.md": new Map() },
			readComments,
		);

		expect(readComments.mock.calls.map(([path]) => path.value)).toEqual(["docs/new.md"]);
		expect(deps.getContent.mock.calls).toEqual([["docs/new.md"]]);
	});
});
