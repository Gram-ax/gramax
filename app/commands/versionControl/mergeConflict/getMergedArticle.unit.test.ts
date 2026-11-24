import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import DocCreator from "@ext/git/core/Diff/logic/test/utils/DocCreator";
import ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";
import type { JSONContent } from "@tiptap/core";
import getMergedArticle from "./getMergedArticle";

// The private context carries link and resource managers and mounts an LFS loader; building one
// here would be a fixture about parsing, and what this suite is about is which versions are merged.
jest.mock("@ext/markdown/core/Parser/ParserContext/PrivateParserContext", () => ({
	createPrivateParserContext: (context: unknown) => context,
}));

const root = new Path("merged-article-test");
const REPO_PATH = "article.md";

const memoryFileProvider = () => {
	const files = new Map<string, string>();
	const fp = {
		delete: async (file: Path) => void files.delete(file.value),
		exists: async (file: Path) => files.has(file.value),
		read: async (file: Path) => {
			const content = files.get(file.value);
			if (content !== undefined) return content;
			throw Object.assign(new Error("not found"), { code: "NotFound" });
		},
		move: async (from: Path, to: Path) => {
			files.set(to.value, files.get(from.value)!);
			files.delete(from.value);
		},
		write: async (file: Path, content: string | Buffer) => void files.set(file.value, content.toString()),
	} as FileProvider;
	return { files, fp };
};

const blob = (oid: string) => root.join(new Path(".git/gramax/blobs")).join(new Path(oid)).value;

const record = (): ArticleConflictRecord => ({
	base: { oid: "base-oid", path: REPO_PATH },
	incoming: { oid: "incoming-oid", path: REPO_PATH },
	incomingCommit: {
		authorEmail: "incoming@example.com",
		authorName: "Incoming Author",
		oid: "commit-oid",
		timestamp: 1_789_718_400,
	},
	mineFallback: { oid: "mine-oid", path: REPO_PATH },
	operationId: "operation-1",
	properties: [],
	path: REPO_PATH,
	unresolvedCount: 1,
});

const parseParagraphs = async (markdown: string): Promise<JSONContent> => ({
	content: markdown
		.split(/\n{2,}/)
		.map((block) => block.trim())
		.filter(Boolean)
		.map((text) => DocCreator.p(text)),
	type: "doc",
});

const texts = (content: JSONContent[] | undefined) =>
	(content ?? []).map((node) => node.content?.map((child) => child.text).join("") ?? "");

const setup = async ({ withRecord = true } = {}) => {
	const { files, fp } = memoryFileProvider();
	const manifest = new ConflictManifestProvider(root, fp);
	files.set(blob("base-oid"), "First\n\nSecond\n\nThird");
	files.set(blob("incoming-oid"), "First\n\nSecond\n\nThird, incoming");
	files.set(blob("mine-oid"), "First\n\nSecond\n\nThird");
	if (withRecord) await manifest.saveConflict(record());

	const article = {
		getContent: async () => "First, mine\n\nSecond\n\nThird",
		ref: { path: new Path(REPO_PATH) },
		type: ItemType.article,
	};
	const catalog = {
		findItemByItemPath: () => article,
		getRepositoryRelativePath: () => new Path(REPO_PATH),
		props: { language: "en" },
		repo: { conflictManifest: manifest },
	};

	Reflect.set(getMergedArticle, "_app", {
		parser: { editParse: (markdown: string) => parseParagraphs(markdown) },
		parserContextFactory: { fromArticle: async () => ({}) },
		wm: { current: () => ({ getCatalog: async () => catalog }) },
	});

	return { files, manifest };
};

const call = () => getMergedArticle.do({ articlePath: new Path(REPO_PATH), catalogName: "docs", ctx: {} as never });

describe("getMergedArticle", () => {
	test("merges the working copy with the frozen sides of the conflict", async () => {
		await setup();

		const merged = await call();

		expect(merged.conflicts).toEqual([]);
		expect(texts(merged.doc.content)).toEqual(["First, mine", "Second", "Third, incoming"]);
		expect(merged.mineFrom).toBe("working-copy");
	});

	test("gives nothing when the article is not in the conflict manifest", async () => {
		await setup({ withRecord: false });

		expect(await call()).toBeNull();
	});

	// Without a frozen base there is nothing to merge against, and the caller keeps the markers git wrote.
	test("gives nothing when a frozen side never reached the blobs", async () => {
		const { files } = await setup();
		files.delete(blob("base-oid"));

		expect(await call()).toBeNull();
	});
});
