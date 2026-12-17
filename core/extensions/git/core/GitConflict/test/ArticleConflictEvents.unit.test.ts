import { createEventEmitter, type Event } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import { RwLock } from "@core/utils/rwlock";
import ArticleConflictEvents from "@ext/git/core/GitConflict/ArticleConflictEvents";
import finalizeConflictOperation from "@ext/git/core/GitConflict/logic/finalizeConflictOperation";
import type FormatterEvents from "@ext/markdown/core/edit/logic/Formatter/FormatterEvents";
import type { JSONContent } from "@tiptap/core";

jest.mock("@ext/git/core/GitConflict/logic/finalizeConflictOperation");

type ArticleEvents = Event<"item-pre-save", { item: TestArticle; mutable: { content: string; props: object } }> &
	Event<"item-changed", { item: TestArticle; status: string }> &
	Event<"item-update-content", { item: TestArticle }>;

type TestArticle = {
	events: ReturnType<typeof createEventEmitter<ArticleEvents>>;
	parsedContent: ReturnType<typeof RwLock.store<{ tree: JSONContent } | null>>;
	ref: { path: Path };
};

const incomingCommit = {
	authorEmail: "incoming@example.com",
	authorName: "Incoming Author",
	oid: "incoming",
	timestamp: 1_789_761_600,
};

const conflict = {
	base: null,
	incoming: null,
	incomingCommit,
	mineFallback: null,
	operationId: "incoming:article.md",
	path: "article.md",
	properties: [],
	unresolvedCount: 1,
};

const conflictNode = (resolution: string | null = null): JSONContent => ({
	attrs: { resolution },
	content: [
		{ attrs: { kind: "mine" }, type: "gitConflictMineSide" },
		{ attrs: { kind: "incoming" }, type: "gitConflictIncomingSide" },
	],
	type: "gitConflict",
});

const setup = ({
	active = false,
	stored = true,
	record = conflict,
}: {
	active?: boolean;
	stored?: boolean;
	record?: typeof conflict;
} = {}) => {
	const formatterEvents = createEventEmitter<FormatterEvents>();
	const setUnresolvedCount = jest.fn();
	const removeConflict = jest.fn();
	const manifest = {
		read: jest.fn(async () => ({ files: stored ? { "article.md": record } : {}, operations: {} })),
		removeConflict,
		setUnresolvedCount,
	};
	const catalog = {
		getRepositoryRelativePath: () => new Path("article.md"),
		repo: {
			conflictManifest: manifest,
			flushGitStaging: jest.fn(),
			getState: jest.fn(async () => ({
				inner: active
					? { data: { conflictFiles: [{ path: "article.md" }] }, value: "stashConflict" }
					: { value: "default" },
			})),
		},
	};
	const article: TestArticle = {
		events: createEventEmitter<ArticleEvents>(),
		parsedContent: RwLock.store(null),
		ref: { path: new Path("docs/article.md") },
	};
	const context = {
		getArticle: () => article,
		getCatalog: () => catalog,
	};
	new ArticleConflictEvents({ events: formatterEvents } as never).mount();
	return { article, catalog, context, formatterEvents, manifest, removeConflict, setUnresolvedCount };
};

test("rejects saving a document that lost a persisted conflict node", async () => {
	const { article, context, formatterEvents } = setup();
	await formatterEvents.emit("render", {
		context: context as never,
		tree: { content: [{ type: "paragraph" }], type: "doc" },
		markdown: "plain text",
	});

	await expect(
		article.events.emit("item-pre-save", {
			item: article,
			mutable: { content: "plain text", props: {} },
		}),
	).rejects.toThrow(/must be resolved/i);
});

test("lets a document with no node save while only its properties are in dispute", async () => {
	// A property conflict has nothing in the body to hold a node: the disagreement lives in the
	// record, and the article saves as the ordinary article it is.
	const { article, context, formatterEvents } = setup({
		record: {
			...conflict,
			properties: [{ incoming: "Theirs", key: "title", mine: "Mine" }] as never,
			unresolvedCount: 1,
		},
	});
	await formatterEvents.emit("render", {
		context: context as never,
		tree: { content: [{ type: "paragraph" }], type: "doc" },
		markdown: "plain text",
	});

	await expect(
		article.events.emit("item-pre-save", { item: article, mutable: { content: "plain text", props: {} } }),
	).resolves.toBe(true);
});

// The article the repository deleted while it was being edited here: the decision is "keep it or let
// it go", and it lives in the record. Nothing in the body holds it, so an ordinary save — the one the
// editor makes on opening the article — must not be read as a node that went missing.
test("lets a document with no node save while the repository deleted it", async () => {
	const { article, context, formatterEvents } = setup({
		record: {
			...conflict,
			base: { oid: "base", path: "article.md" },
			incoming: null,
			mineFallback: { oid: "mine", path: "article.md" },
			unresolvedCount: 1,
		},
	});
	await formatterEvents.emit("render", {
		context: context as never,
		tree: { content: [{ type: "paragraph" }], type: "doc" },
		markdown: "plain text",
	});

	await expect(
		article.events.emit("item-pre-save", { item: article, mutable: { content: "plain text", props: {} } }),
	).resolves.toBe(true);
});

test("rejects saving a document that lost a node while a repository conflict is active", async () => {
	const { article, context, formatterEvents } = setup({ active: true, stored: false });
	await formatterEvents.emit("render", {
		context: context as never,
		tree: { content: [{ type: "paragraph" }], type: "doc" },
		markdown: "plain text",
	});

	await expect(
		article.events.emit("item-pre-save", {
			item: article,
			mutable: { content: "plain text", props: {} },
		}),
	).rejects.toThrow(/must be resolved/i);
});

test("updates the unresolved count after a successful save and restores incoming metadata", async () => {
	const { article, context, formatterEvents, setUnresolvedCount } = setup();
	const tree = { content: [conflictNode(), conflictNode()], type: "doc" };
	await formatterEvents.emit("render", { context: context as never, tree, markdown: "conflicted" });
	await article.events.emit("item-pre-save", {
		item: article,
		mutable: { content: "conflicted", props: {} },
	});
	await article.events.emit("item-changed", { item: article, status: "modified" });
	await article.events.emit("item-changed", { item: article, status: "modified" });
	await article.parsedContent.write(() => ({ tree: { content: [conflictNode()], type: "doc" } }));
	await article.events.emit("item-update-content", { item: article });

	expect(setUnresolvedCount).toHaveBeenCalledWith("article.md", 2);
	expect(setUnresolvedCount).toHaveBeenCalledTimes(1);
	expect(await article.parsedContent.read((content) => content?.tree.content?.[0]?.content?.[1]?.attrs)).toEqual({
		author: "Incoming Author",
		date: "2026-09-18T20:00:00.000Z",
		kind: "incoming",
	});
});

// Editing the article is not deciding its fate: the question is whether it stays at all, and the
// answer is not in the text. A count taken from the document alone reports the article as settled
// and the decision is never put to the reader again.
test("counts the deletion still in dispute among what is left to decide", async () => {
	const { article, context, formatterEvents, setUnresolvedCount } = setup({
		record: {
			...conflict,
			base: { oid: "base", path: "article.md" },
			incoming: null,
			mineFallback: { oid: "mine", path: "article.md" },
			unresolvedCount: 1,
		},
	});
	const tree = { content: [{ type: "paragraph" }], type: "doc" };
	await formatterEvents.emit("render", { context: context as never, tree, markdown: "edited while deleted" });
	await article.events.emit("item-pre-save", {
		item: article,
		mutable: { content: "edited while deleted", props: {} },
	});
	await article.events.emit("item-changed", { item: article, status: "modified" });

	expect(setUnresolvedCount).toHaveBeenCalledWith("article.md", 1);
});

test("counts a property still in dispute among what is left to decide", async () => {
	const { article, context, formatterEvents, setUnresolvedCount } = setup({
		record: {
			...conflict,
			properties: [{ incoming: "Theirs", key: "title", mine: "Mine" }] as never,
			unresolvedCount: 2,
		},
	});
	const tree = { content: [conflictNode()], type: "doc" };
	await formatterEvents.emit("render", { context: context as never, tree, markdown: "one node left" });
	await article.events.emit("item-pre-save", {
		item: article,
		mutable: { content: "one node left", props: {} },
	});

	await article.events.emit("item-changed", { item: article, status: "modified" });

	expect(setUnresolvedCount).toHaveBeenCalledWith("article.md", 2);
});

test("keeps the frozen record when the user resolves its last node", async () => {
	const { article, context, formatterEvents, removeConflict, setUnresolvedCount } = setup();
	const tree = { content: [conflictNode("incoming")], type: "doc" };
	await formatterEvents.emit("render", { context: context as never, tree, markdown: "Incoming" });
	await article.events.emit("item-pre-save", {
		item: article,
		mutable: { content: "Incoming", props: {} },
	});
	await article.events.emit("item-changed", { item: article, status: "modified" });

	expect(setUnresolvedCount).toHaveBeenCalledWith("article.md", 0);
	expect(removeConflict).not.toHaveBeenCalled();
});

test("ignores saves that were not produced by the observed formatter render", async () => {
	const { article, context, formatterEvents, manifest } = setup();
	await formatterEvents.emit("render", {
		context: context as never,
		tree: { content: [conflictNode()], type: "doc" },
		markdown: "expected",
	});

	await article.events.emit("item-pre-save", {
		item: article,
		mutable: { content: "different", props: {} },
	});

	expect(manifest.read).not.toHaveBeenCalled();
});

// The decision can still change until the operation is published or the next sync starts.
test("leaves the held git operation open once the article is saved", async () => {
	const { article, context, formatterEvents } = setup();
	const tree = { content: [conflictNode()], type: "doc" };
	await formatterEvents.emit("render", { context: context as never, tree, markdown: "conflicted" });
	await article.events.emit("item-pre-save", {
		item: article,
		mutable: { content: "conflicted", props: {} },
	});
	await article.events.emit("item-changed", { item: article, status: "modified" });

	expect(finalizeConflictOperation).not.toHaveBeenCalled();
});

test("leaves a catalog without a repository alone instead of failing its save pipeline", async () => {
	const { article, context, formatterEvents } = setup();
	const noRepo = { ...(context as never as { getCatalog: () => unknown }), getCatalog: () => ({}) };

	await expect(
		formatterEvents.emit("render", {
			context: noRepo as never,
			tree: { content: [{ type: "paragraph" }], type: "doc" },
			markdown: "plain text",
		}),
	).resolves.toBe(true);

	await expect(
		article.events.emit("item-pre-save", { item: article, mutable: { content: "plain text", props: {} } }),
	).resolves.toBe(true);
});

test("materializes incoming resources during pre-save and records them in manifest", async () => {
	const apply = jest.fn(async () => undefined);
	const bytes = Buffer.from("img-bytes");
	const readFile = jest.fn(async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
	const write = jest.fn(async () => undefined);
	const { article, catalog, context, formatterEvents, manifest, setUnresolvedCount } = setup({
		record: {
			...conflict,
			incoming: { oid: "inc-oid", path: "old/article.md" },
			path: "article.md",
		} as never,
	});
	Object.assign(manifest, { apply });
	Object.assign(catalog.repo, {
		fileProvider: { exists: async () => false, mkdir: jest.fn(async () => undefined), write },
		gvc: { readFile },
		path: new Path("repo"),
	});

	const tree: JSONContent = {
		content: [
			{
				attrs: { resolution: "incoming" },
				content: [
					{ attrs: { kind: "mine" }, type: "gitConflictMineSide" },
					{
						attrs: { kind: "incoming" },
						content: [{ attrs: { src: "./pic.webp" }, type: "image" }],
						type: "gitConflictIncomingSide",
					},
				],
				type: "gitConflict",
			},
		],
		type: "doc",
	};

	await formatterEvents.emit("render", { context: context as never, markdown: "Incoming", tree });
	await article.events.emit("item-pre-save", { item: article, mutable: { content: "Incoming", props: {} } });

	expect(readFile).toHaveBeenCalledWith(new Path("old/pic.webp"), { commit: "incoming" });
	expect(write).toHaveBeenCalledWith(new Path("repo/pic.webp"), bytes);
	expect(apply).toHaveBeenCalledWith({
		materializedResources: [{ path: "article.md", resources: ["pic.webp"] }],
	});
	expect(setUnresolvedCount).not.toHaveBeenCalled();

	await article.events.emit("item-changed", { item: article, status: "modified" });
	expect(setUnresolvedCount).toHaveBeenCalledWith("article.md", 0);
});

test("aborts save in pre-save before updating unresolved count when resource materialization fails", async () => {
	const readFile = jest.fn(async () => {
		throw new Error("lfs pull failed");
	});
	const { article, catalog, context, formatterEvents, setUnresolvedCount } = setup({
		record: {
			...conflict,
			incoming: { oid: "inc-oid", path: "old/article.md" },
			path: "article.md",
		} as never,
	});
	Object.assign(catalog.repo, {
		fileProvider: { exists: async () => false, write: jest.fn() },
		gvc: { readFile },
		path: new Path("repo"),
	});

	const tree: JSONContent = {
		content: [
			{
				attrs: { resolution: "incoming" },
				content: [
					{ attrs: { kind: "mine" }, type: "gitConflictMineSide" },
					{
						attrs: { kind: "incoming" },
						content: [{ attrs: { src: "./pic.webp" }, type: "image" }],
						type: "gitConflictIncomingSide",
					},
				],
				type: "gitConflict",
			},
		],
		type: "doc",
	};

	await formatterEvents.emit("render", { context: context as never, markdown: "Incoming", tree });
	await expect(
		article.events.emit("item-pre-save", { item: article, mutable: { content: "Incoming", props: {} } }),
	).rejects.toThrow("lfs pull failed");

	await article.events.emit("item-changed", { item: article, status: "modified" });
	expect(setUnresolvedCount).not.toHaveBeenCalled();
});
