import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import resolveArticleDispute from "./resolveArticleDispute";

jest.mock("react", () => ({ ...jest.requireActual("react"), useLayoutEffect: jest.requireActual("react").useEffect }));
jest.mock("@ext/markdown/core/Parser/ParserContext/PrivateParserContext", () => ({
	createPrivateParserContext: (context: unknown) => context,
}));

const root = new Path("resolve-property-test");
const REPO_PATH = "article.md";

const memoryFileProvider = () => {
	const files = new Map<string, string>();
	return {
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
};

let calls: string[] = [];

const disputes = [
	{ incoming: "Theirs", key: "title", mine: "Mine" },
	{ incoming: 2, key: "order", mine: 1 },
];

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
	path: REPO_PATH,
	properties: disputes,
	unresolvedCount: 2,
});

const setup = async (overrides: Partial<ArticleConflictRecord> = {}, body = "Body with no marker.\n") => {
	const manifest = new ConflictManifestProvider(root, memoryFileProvider());
	await manifest.saveConflict({ ...record(), ...overrides });
	const apply = jest.spyOn(manifest, "apply").mockImplementation(function (this: never, ...args: never[]) {
		calls.push("apply");
		return ConflictManifestProvider.prototype.apply.apply(manifest, args as never);
	} as never);
	calls = [];
	const article = {
		getContent: async () => body,
		props: { order: 1, title: "Mine" },
		ref: { path: new Path(REPO_PATH) },
		type: ItemType.article,
		save: jest.fn(async () => void calls.push("save")),
		setMergedProps: jest.fn(),
	};
	const catalog = {
		findItemByItemPath: () => article,
		getItemRefPath: (path: Path) => path,
		getRepositoryRelativePath: () => new Path(REPO_PATH),
		props: { language: "ru" },
		repo: { conflictManifest: manifest },
	};

	Reflect.set(resolveArticleDispute, "_app", {
		parser: { editParse: async () => ({ content: nodes, type: "doc" }) },
		parserContextFactory: { fromArticle: async () => ({}) },
		wm: { current: () => ({ getCatalog: async () => catalog }) },
	});

	return { apply, article, calls, manifest };
};

let nodes: { attrs?: { resolution: string | null }; type: string }[] = [];

const call = (key: string, side: "mine" | "incoming") =>
	resolveArticleDispute.do({
		articlePath: new Path(REPO_PATH),
		catalogName: "docs",
		ctx: {} as never,
		dispute: { key, kind: "property" },
		side,
	});

describe("resolveArticleDispute: a property", () => {
	beforeEach(() => {
		nodes = [{ type: "paragraph" }];
	});

	test("writes the chosen value and leaves the other dispute open", async () => {
		const { apply, article } = await setup();

		await call("title", "incoming");

		expect(article.setMergedProps).toHaveBeenCalledWith({ order: 1, title: "Theirs" });
		expect(apply).toHaveBeenCalledWith({
			counts: [{ path: REPO_PATH, unresolvedCount: 1 }],
			properties: [{ path: REPO_PATH, properties: [{ ...disputes[0], decided: "incoming" }, disputes[1]] }],
		});
	});

	test("drops a key whose chosen side does not have it", async () => {
		const { article } = await setup({
			properties: [{ incoming: "Theirs", key: "description", mine: undefined }],
			unresolvedCount: 1,
		});

		await call("description", "mine");

		expect(article.setMergedProps).toHaveBeenCalledWith({ order: 1, title: "Mine" });
	});

	test("writes one catalog property and keeps the others in the list", async () => {
		const { article } = await setup({
			properties: [{ incoming: ["done"], key: "properties.status", mine: ["review"] }],
			unresolvedCount: 1,
		});
		Object.assign(article.props, {
			properties: [
				{ id: "status", value: ["review"] },
				{ id: "release", value: ["december"] },
			],
		});

		await call("properties.status", "incoming");

		expect(article.setMergedProps).toHaveBeenCalledWith({
			order: 1,
			properties: [
				{ id: "status", value: ["done"] },
				{ id: "release", value: ["december"] },
			],
			title: "Mine",
		});
	});

	// Git holds the path unmerged until publish, and publish stages the paths the manifest names.
	test("keeps the record when the last thing in dispute is decided", async () => {
		const { apply } = await setup({ properties: [disputes[0]], unresolvedCount: 1 });

		await call("title", "mine");

		expect(apply).toHaveBeenCalledWith({
			counts: [{ path: REPO_PATH, unresolvedCount: 0 }],
			properties: [{ path: REPO_PATH, properties: [{ ...disputes[0], decided: "mine" }] }],
		});
	});

	// The count can be stale: a body conflict resolved outside the editor lowers nothing, and
	// subtracting one from it would leave a record with a count and nothing to act on.
	test("counts what the document still holds instead of subtracting one", async () => {
		const { apply } = await setup({ properties: [disputes[0]], unresolvedCount: 2 });

		await call("title", "mine");

		expect(apply).toHaveBeenCalledWith({
			counts: [{ path: REPO_PATH, unresolvedCount: 0 }],
			properties: [{ path: REPO_PATH, properties: [{ ...disputes[0], decided: "mine" }] }],
		});
	});

	test("keeps the count when the document still holds a conflict node", async () => {
		nodes = [{ attrs: { resolution: null }, type: "gitConflict" }];
		const { apply } = await setup({ properties: [disputes[0]], unresolvedCount: 2 });

		await call("title", "mine");

		expect(apply).toHaveBeenCalledWith({
			counts: [{ path: REPO_PATH, unresolvedCount: 1 }],
			properties: [{ path: REPO_PATH, properties: [{ ...disputes[0], decided: "mine" }] }],
		});
	});

	// The decision stays on the record: the stripe keeps showing it, and the other side can still be taken.
	test("takes the other side of a dispute already decided", async () => {
		const { apply, article } = await setup({
			properties: [{ ...disputes[0], decided: "mine" }],
			unresolvedCount: 0,
		});

		await call("title", "incoming");

		expect(article.setMergedProps).toHaveBeenCalledWith({ order: 1, title: "Theirs" });
		expect(apply).toHaveBeenCalledWith({
			counts: [{ path: REPO_PATH, unresolvedCount: 0 }],
			properties: [{ path: REPO_PATH, properties: [{ ...disputes[0], decided: "incoming" }] }],
		});
	});

	// The save fires a file event that the staging guard answers by reading the manifest; writing the
	// decision afterwards lets it answer from the version before the decision.
	test("writes the decision before it saves the article", async () => {
		const { calls } = await setup();

		await call("title", "incoming");

		expect(calls).toEqual(["apply", "save"]);
	});

	// The body is the article's: its images register with the article's resources, so a parse without
	// the article's context throws, and the decision is lost.
	test("decides a property of an article with an image in its body", async () => {
		global.ResizeObserver = jest.fn().mockImplementation(() => ({
			observe: jest.fn(),
			unobserve: jest.fn(),
			disconnect: jest.fn(),
		}));
		const { apply } = await setup({ properties: [disputes[0]], unresolvedCount: 1 }, "Text\n\n![](./image.png)\n");
		const registered: string[] = [];
		const resourceManager = { set: (path: Path) => void registered.push(path.value) };
		const articleContext = new Proxy({ getResourceManager: () => resourceManager } as Record<string, unknown>, {
			// Not `then`: an object that has one is awaited as a promise and never settles.
			get: (target, key) => target[key as string] ?? (key === "then" ? undefined : () => undefined),
		});
		Reflect.set(resolveArticleDispute, "_app", {
			...Reflect.get(resolveArticleDispute, "_app"),
			parser: new MarkdownParser(),
			parserContextFactory: { fromArticle: async () => articleContext },
		});

		await call("title", "incoming");

		expect(registered).toEqual(["./image.png"]);
		expect(apply).toHaveBeenCalledWith({
			counts: [{ path: REPO_PATH, unresolvedCount: 0 }],
			properties: [{ path: REPO_PATH, properties: [{ ...disputes[0], decided: "incoming" }] }],
		});
	});
});
