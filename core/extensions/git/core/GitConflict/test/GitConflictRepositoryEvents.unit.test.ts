import { createEventEmitter } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type CatalogEvents from "@core/FileStructue/Catalog/CatalogEvents";
import type FileStructure from "@core/FileStructue/FileStructure";
import type { FSEvents } from "@core/FileStructue/FileStructure";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import GitConflictRepositoryEvents from "@ext/git/core/GitConflict/GitConflictRepositoryEvents";
import finalizeConflictOperation from "@ext/git/core/GitConflict/logic/finalizeConflictOperation";
import hasOpenConflicts from "@ext/git/core/GitConflict/logic/hasOpenConflicts";
import ingestArticleConflict from "@ext/git/core/GitConflict/logic/ingestArticleConflict";
import partitionArticleConflicts from "@ext/git/core/GitConflict/logic/partitionArticleConflicts";
import persistArticleConflicts from "@ext/git/core/GitConflict/logic/persistArticleConflicts";
import pruneResolvedArticleConflicts from "@ext/git/core/GitConflict/logic/pruneResolvedArticleConflicts";
import type { GitVersionControlEvents } from "@ext/git/core/GitVersionControl/GitVersionControl";
import type { RepositoryEvents } from "@ext/git/core/Repository/Repository";
import type { JSONContent } from "@tiptap/core";

jest.mock("@ext/git/core/GitConflict/logic/partitionArticleConflicts");
jest.mock("@ext/git/core/GitConflict/logic/persistArticleConflicts");
jest.mock("@ext/git/core/GitConflict/logic/pruneResolvedArticleConflicts");
jest.mock("@ext/git/core/GitConflict/logic/ingestArticleConflict");
jest.mock("@ext/git/core/GitConflict/logic/finalizeConflictOperation");
jest.mock("@ext/markdown/core/Parser/ParserContext/PrivateParserContext", () => ({
	createPrivateParserContext: (context: object) => ({ ...context }),
}));

const MERGED_MARKDOWN = "<<<<<<< HEAD\nmine\n=======\nincoming\n>>>>>>> origin/master\n";

const INCOMING_COMMIT = {
	authorEmail: "incoming@example.com",
	authorName: "Incoming Author",
	oid: "commit-1",
	timestamp: 1_789_718_400,
};

const inlineFile = (path: string, overrides: Record<string, unknown> = {}) => ({
	base: { oid: `base:${path}`, path },
	content: MERGED_MARKDOWN,
	incoming: { oid: `incoming:${path}`, path },
	incomingCommit: INCOMING_COMMIT,
	mineFallback: { oid: `mine:${path}`, path },
	path,
	unresolvedCount: 1,
	...overrides,
});

const article = {
	events: { emit: jest.fn() },
	getContent: async () => MERGED_MARKDOWN,
	parsedContent: { write: jest.fn() },
	setMergedProps: jest.fn(),
	type: ItemType.article,
	updateContent: jest.fn(),
};

const setup = async ({ basePath = "catalog" }: { basePath?: string } = {}) => {
	const fsEvents = createEventEmitter<FSEvents>();
	const catalogEvents = createEventEmitter<CatalogEvents>();
	const repoEvents = createEventEmitter<RepositoryEvents>();
	const gvcEvents = createEventEmitter<GitVersionControlEvents>();
	const conflictManifest = {
		apply: jest.fn(),
		getUnresolvedConflictRecords: jest.fn(),
		read: jest.fn(async () => ({ files: {}, operations: {}, version: 1 })),
		readSnapshot: jest.fn(),
		removeConflict: jest.fn(),
		setUnresolvedCount: jest.fn(),
	};
	const repo = {
		conflictManifest,
		events: repoEvents,
		fileProvider: { write: jest.fn() },
		path: new Path(basePath),
		gvc: { events: gvcEvents, resetCachedStatus: jest.fn() },
		getState: jest.fn(async () => ({ inner: { value: "default" }, resolveMerge: jest.fn(), saveState: jest.fn() })),
	};
	const catalog = {
		basePath: new Path(basePath),
		events: catalogEvents,
		customProviders: {},
		findItemByItemPath: () => article,
		getItemRefPath: (path: Path) => path,
		props: { language: "en" },
		repo,
		update: jest.fn(async () => catalog),
	} as unknown as Catalog;
	const fs = { events: fsEvents } as unknown as FileStructure;
	const parser = { editParse: jest.fn(), parse: jest.fn() };
	const formatter = { render: jest.fn(async () => MERGED_MARKDOWN) };
	const parserContextFactory = { fromArticle: jest.fn() };
	new GitConflictRepositoryEvents(fs, parser as never, formatter as never, parserContextFactory as never).mount();
	await fsEvents.emit("catalog-read", { catalog, fs });
	await catalogEvents.emit("repository-set", { catalog });
	return {
		catalog,
		catalogEvents,
		conflictManifest,
		formatter,
		fs,
		fsEvents,
		gvcEvents,
		parser,
		parserContextFactory,
		repo,
		repoEvents,
	};
};

describe("GitConflictRepositoryEvents", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		(ingestArticleConflict as jest.Mock).mockResolvedValue({
			conflicts: 1,
			doc: { content: [], type: "doc" },
			mineFrom: "working-copy",
			minePropsFrom: "working-copy",
			properties: [],
			props: {},
			unionedProperties: [],
		});
		jest.mocked(persistArticleConflicts).mockResolvedValue(true);
	});

	// The publish panel builds a diff against HEAD, and that mounts a catalog of its own over the same
	// repository. Its articles are the committed text — no markers anywhere — so reconciling the
	// manifest against it would declare every open conflict settled.
	test("leaves a scoped view of the catalog alone", async () => {
		await setup({ basePath: "catalog:HEAD" });

		expect(pruneResolvedArticleConflicts).not.toHaveBeenCalled();
	});

	test("replaces inline sync conflicts with fallback files and persists them", async () => {
		const { catalog, conflictManifest, repoEvents } = await setup();
		const inline = [inlineFile("article.md")];
		const fallback = [{ path: "image.png" }];
		const mutable = { mergeData: [...inline, ...fallback] };
		jest.mocked(partitionArticleConflicts).mockResolvedValue({ fallback, inline } as never);

		await repoEvents.emit("conflicts-detected", {
			mutable: mutable as never,
			repo: catalog.repo,
			sourceData: {} as never,
		});

		expect(pruneResolvedArticleConflicts).toHaveBeenCalledWith(catalog, expect.anything());
		expect(conflictManifest.apply).toHaveBeenCalledTimes(1);
		expect(conflictManifest.apply).toHaveBeenCalledWith({
			properties: [{ path: "article.md", properties: [] }],
			upsert: [expect.objectContaining({ path: "article.md", unresolvedCount: 1 })],
		});
		expect(mutable.mergeData).toEqual(fallback);
	});

	test("resolves repository state when every sync conflict can be shown inline", async () => {
		const { catalog, repo, repoEvents } = await setup();
		const sourceData = {} as never;
		const resolveMerge = jest.fn();
		repo.getState.mockResolvedValue({ inner: { value: "default" }, resolveMerge, saveState: jest.fn() } as never);
		const file = inlineFile("article.md");
		jest.mocked(partitionArticleConflicts).mockResolvedValue({
			fallback: [],
			inline: [file],
		} as never);
		const mutable = { mergeData: [file] };

		await repoEvents.emit("conflicts-detected", {
			mutable: mutable as never,
			repo: catalog.repo,
			sourceData,
		});

		expect(resolveMerge).toHaveBeenCalledWith([], sourceData);
		expect(repo.gvc.resetCachedStatus).toHaveBeenCalledTimes(1);
		expect(mutable.mergeData).toEqual([]);
	});

	test("keeps the frozen sides of an article the merge settled, until the merge is published", async () => {
		const { catalog, conflictManifest, formatter, repo, repoEvents } = await setup();
		formatter.render.mockResolvedValue("A body both sides agree on.");
		repo.getState.mockResolvedValue({
			inner: { data: { conflictFiles: [{ path: "article.md" }] }, value: "stashConflict" },
			resolveMerge: jest.fn(),
			saveState: jest.fn(),
		} as never);
		(ingestArticleConflict as jest.Mock).mockResolvedValue({
			conflicts: 0,
			doc: { content: [], type: "doc" },
			properties: [],
			props: {},
			unionedProperties: [],
		});
		const file = inlineFile("article.md");
		jest.mocked(partitionArticleConflicts).mockResolvedValue({
			fallback: [],
			inline: [file],
		} as never);

		await repoEvents.emit("conflicts-detected", {
			mutable: { mergeData: [file] } as never,
			repo: catalog.repo,
			sourceData: {} as never,
		});

		expect(conflictManifest.removeConflict).not.toHaveBeenCalled();
		expect(conflictManifest.apply).toHaveBeenCalledTimes(1);
		expect(conflictManifest.apply).toHaveBeenCalledWith({
			properties: [{ path: "article.md", properties: [] }],
			upsert: [
				expect.objectContaining({
					base: file.base,
					incoming: file.incoming,
					mineFallback: file.mineFallback,
					path: "article.md",
					unresolvedCount: 0,
				}),
			],
		});
	});

	test("forgets an article the merge settled completely", async () => {
		const { catalog, formatter, repo, repoEvents } = await setup();
		formatter.render.mockResolvedValue("A body both sides agree on.");
		const saveState = jest.fn();
		repo.getState.mockResolvedValue({
			inner: { data: { conflictFiles: [{ path: "article.md" }] }, value: "stashConflict" },
			resolveMerge: jest.fn(),
			saveState,
		} as never);
		(ingestArticleConflict as jest.Mock).mockResolvedValue({
			conflicts: 0,
			doc: { content: [], type: "doc" },
			properties: [],
			props: {},
			unionedProperties: [],
		});
		const file = inlineFile("article.md");
		jest.mocked(partitionArticleConflicts).mockResolvedValue({
			fallback: [],
			inline: [file],
		} as never);

		await repoEvents.emit("conflicts-detected", {
			mutable: { mergeData: [file] } as never,
			repo: catalog.repo,
			sourceData: {} as never,
		});

		expect(saveState).toHaveBeenCalledWith(expect.objectContaining({ data: { conflictFiles: [] } }));
	});

	test("keeps the merge state when a file falls back during the ingest", async () => {
		const { catalog, conflictManifest, repo, repoEvents } = await setup();
		const resolveMerge = jest.fn();
		repo.getState.mockResolvedValue({
			inner: { data: { conflictFiles: [] }, value: "stashConflict" },
			resolveMerge,
			saveState: jest.fn(),
		} as never);
		Object.assign(catalog, {
			findItemByItemPath: (path: Path) => (path.value === "article.md" ? article : null),
		});
		const broken = inlineFile("broken.md");
		const good = inlineFile("article.md");
		jest.mocked(partitionArticleConflicts).mockResolvedValue({
			fallback: [],
			inline: [broken, good],
		} as never);
		const mutable = { mergeData: [broken, good] };

		await repoEvents.emit("conflicts-detected", {
			mutable: mutable as never,
			repo: catalog.repo,
			sourceData: {} as never,
		});

		expect(resolveMerge).not.toHaveBeenCalled();
		expect(mutable.mergeData).toEqual([broken]);
		expect(conflictManifest.apply).toHaveBeenCalledTimes(1);
		expect(conflictManifest.apply).toHaveBeenCalledWith({
			properties: [{ path: "article.md", properties: [] }],
			upsert: [expect.objectContaining({ path: "article.md", unresolvedCount: 1 })],
		});
	});

	test("keeps inline conflicts in the merge flow when their frozen data is missing", async () => {
		const { catalog, conflictManifest, repo, repoEvents } = await setup();
		const inline = [{ path: "article.md" }];
		const mutable = { mergeData: [...inline] };
		jest.mocked(partitionArticleConflicts).mockResolvedValue({ fallback: [], inline } as never);

		await repoEvents.emit("conflicts-detected", {
			mutable: mutable as never,
			repo: catalog.repo,
			sourceData: {} as never,
		});

		expect(mutable.mergeData).toEqual(inline);
		expect(conflictManifest.apply).not.toHaveBeenCalled();
		expect(repo.getState).not.toHaveBeenCalled();
		expect(repo.gvc.resetCachedStatus).not.toHaveBeenCalled();
	});

	// The merge commit an open conflict is holding back belongs before the publication commit, not
	// after it.
	test("closes a held merge before the catalog publishes", async () => {
		const { catalog, repoEvents } = await setup();
		const sourceData = { userName: "Test" } as never;

		await repoEvents.emit("before-publish", { repo: catalog.repo, sourceData });

		expect(finalizeConflictOperation).toHaveBeenCalledWith(catalog.repo, sourceData);
	});

	test("finishes a held stash after removing discarded conflict paths", async () => {
		const { conflictManifest, gvcEvents, repo } = await setup();

		await gvcEvents.emit("reset", {
			paths: [new Path("first.md"), new Path("second.md")],
			reason: "discard",
		});

		expect(conflictManifest.apply).toHaveBeenCalledWith({ remove: ["first.md", "second.md"] });
		expect(finalizeConflictOperation).toHaveBeenCalledWith(repo, null);
		expect(conflictManifest.apply.mock.invocationCallOrder[0]).toBeLessThan(
			jest.mocked(finalizeConflictOperation).mock.invocationCallOrder[0],
		);
	});

	test("discarding the last conflict releases the operation blocking branch switching", async () => {
		const { conflictManifest, gvcEvents, repo } = await setup();
		const files = { "article.md": { path: "article.md", properties: [], unresolvedCount: 1 } };
		const operations = { checkout: { kind: "stash", stashOids: ["held-stash"] } };
		conflictManifest.read.mockResolvedValue({ files, operations, version: 1 });
		conflictManifest.apply.mockImplementation(async ({ remove }: { remove: string[] }) => {
			for (const path of remove) delete files[path];
		});
		Object.assign(conflictManifest, {
			removeOperation: jest.fn(async (id: string) => void delete operations[id]),
			sweepSnapshots: jest.fn(),
		});
		const deleteStash = jest.fn();
		Object.assign(repo.gvc, { deleteStash });
		Object.assign(repo, { noteSettledByConflicts: jest.fn(), resetCachedStatus: jest.fn() });
		jest.mocked(finalizeConflictOperation).mockImplementationOnce(
			jest.requireActual<typeof import("@ext/git/core/GitConflict/logic/finalizeConflictOperation")>(
				"@ext/git/core/GitConflict/logic/finalizeConflictOperation",
			).default,
		);

		expect(await hasOpenConflicts(repo as never)).toBe(true);
		await gvcEvents.emit("reset", { paths: [new Path("article.md")], reason: "discard" });

		expect(files).toEqual({});
		expect(operations).toEqual({});
		expect(deleteStash).toHaveBeenCalledTimes(1);
		expect(await hasOpenConflicts(repo as never)).toBe(false);
	});

	test("persists the full inline snapshot after merge resolution", async () => {
		const { catalog, repoEvents } = await setup();
		const conflictFiles = [{ path: "article.md" }, { path: "image.png" }];
		const mergeFiles = [{ path: "article.md" }, { path: "image.png" }];
		const inline = [mergeFiles[0]];
		const stateProvider = { convertToMergeResultContent: jest.fn().mockResolvedValue(mergeFiles) };
		jest.mocked(partitionArticleConflicts).mockResolvedValue({ fallback: [mergeFiles[1]], inline } as never);

		await repoEvents.emit("merge-resolved", {
			files: [],
			repo: catalog.repo,
			sourceData: {} as never,
			state: { data: { conflictFiles }, value: "stashConflict" } as never,
			stateProvider: stateProvider as never,
		});

		expect(stateProvider.convertToMergeResultContent).toHaveBeenCalledWith(conflictFiles);
		expect(persistArticleConflicts).toHaveBeenCalledWith(inline, catalog.repo.conflictManifest);
	});

	test("writes the merged properties with the merged body and records what stayed in dispute", async () => {
		const { catalog, conflictManifest, repo, repoEvents } = await setup();
		repo.getState.mockResolvedValue({
			inner: { value: "default" },
			resolveMerge: jest.fn(),
			saveState: jest.fn(),
		} as never);
		const disputes = [{ incoming: "Theirs", key: "title", mine: "Mine" }];
		(ingestArticleConflict as jest.Mock).mockResolvedValue({
			conflicts: 1,
			doc: { content: [], type: "doc" },
			mineFrom: "working-copy",
			minePropsFrom: "working-copy",
			properties: disputes,
			props: { description: "Theirs", title: "Mine" },
			unionedProperties: [],
		});
		const file = inlineFile("article.md");
		jest.mocked(partitionArticleConflicts).mockResolvedValue({
			fallback: [],
			inline: [file],
		} as never);

		await repoEvents.emit("conflicts-detected", {
			mutable: { mergeData: [file] } as never,
			repo: catalog.repo,
			sourceData: {} as never,
		});

		expect(article.setMergedProps).toHaveBeenCalledWith({ description: "Theirs", title: "Mine" });
		expect(conflictManifest.apply).toHaveBeenCalledTimes(1);
		expect(conflictManifest.apply).toHaveBeenCalledWith({
			properties: [{ path: "article.md", properties: disputes }],
			upsert: [expect.objectContaining({ path: "article.md", properties: disputes, unresolvedCount: 2 })],
		});
		expect(conflictManifest.apply.mock.invocationCallOrder[0]).toBeLessThan(
			article.updateContent.mock.invocationCallOrder[0],
		);
	});

	test("marks a pre-existing record resolved when a second round cannot be merged", async () => {
		const { catalog, conflictManifest, repoEvents } = await setup();
		conflictManifest.read.mockResolvedValue({
			files: { "article.md": { path: "article.md", properties: [], unresolvedCount: 1 } },
			operations: {},
			version: 1,
		});
		(ingestArticleConflict as jest.Mock).mockResolvedValue(null);
		const file = inlineFile("article.md");
		jest.mocked(partitionArticleConflicts).mockResolvedValue({
			fallback: [],
			inline: [file],
		} as never);
		const mutable = { mergeData: [file] };

		await repoEvents.emit("conflicts-detected", {
			mutable: mutable as never,
			repo: catalog.repo,
			sourceData: {} as never,
		});

		expect(conflictManifest.apply).toHaveBeenCalledTimes(1);
		expect(conflictManifest.apply).toHaveBeenCalledWith({ resolved: ["article.md"] });
		expect(mutable.mergeData).toEqual([file]);
	});

	test("never writes a fresh conflict to the manifest when ingest falls back", async () => {
		const { catalog, conflictManifest, repoEvents } = await setup();
		(ingestArticleConflict as jest.Mock).mockResolvedValue(null);
		const file = inlineFile("fresh.md");
		jest.mocked(partitionArticleConflicts).mockResolvedValue({
			fallback: [],
			inline: [file],
		} as never);
		const mutable = { mergeData: [file] };

		await repoEvents.emit("conflicts-detected", {
			mutable: mutable as never,
			repo: catalog.repo,
			sourceData: {} as never,
		});

		expect(conflictManifest.apply).not.toHaveBeenCalled();
		expect(mutable.mergeData).toEqual([file]);
	});

	test("preserves existing base and properties in memory on a second round before ingesting", async () => {
		const { catalog, conflictManifest, repoEvents } = await setup();
		const existingBase = { oid: "base-round-1", path: "article.md" };
		const existingProperties = [{ incoming: "Theirs", key: "title", mine: "Mine" }];
		conflictManifest.read.mockResolvedValue({
			files: {
				"article.md": {
					base: existingBase,
					incoming: { oid: "incoming-round-1", path: "article.md" },
					incomingCommit: INCOMING_COMMIT,
					mineFallback: { oid: "mine-round-1", path: "article.md" },
					operationId: "op-1",
					path: "article.md",
					properties: existingProperties,
					unresolvedCount: 1,
				},
			},
			operations: {},
			version: 1,
		});
		const file = inlineFile("article.md", {
			base: { oid: "base-round-2", path: "article.md" },
			incoming: { oid: "incoming-round-2", path: "article.md" },
		});
		jest.mocked(partitionArticleConflicts).mockResolvedValue({
			fallback: [],
			inline: [file],
		} as never);

		await repoEvents.emit("conflicts-detected", {
			mutable: { mergeData: [file] } as never,
			repo: catalog.repo,
			sourceData: {} as never,
		});

		expect(ingestArticleConflict).toHaveBeenCalledWith(
			file.content,
			expect.objectContaining({
				base: existingBase,
				incoming: { oid: "incoming-round-2", path: "article.md" },
				properties: existingProperties,
			}),
			conflictManifest,
			expect.any(Function),
			expect.anything(),
			expect.any(Function),
		);
	});

	test("reuses one repository subscription across catalog reloads and targets the latest catalog", async () => {
		const { catalog: firstCatalog, fs, fsEvents, repo, repoEvents } = await setup();
		const secondCatalog = {
			...firstCatalog,
			events: createEventEmitter<CatalogEvents>(),
		} as unknown as Catalog;
		jest.mocked(pruneResolvedArticleConflicts).mockClear();

		await fsEvents.emit("catalog-read", { catalog: secondCatalog, fs });

		expect(pruneResolvedArticleConflicts).toHaveBeenCalledTimes(1);
		expect(pruneResolvedArticleConflicts).toHaveBeenCalledWith(secondCatalog, expect.anything());

		jest.mocked(pruneResolvedArticleConflicts).mockClear();
		const file = inlineFile("article.md");
		jest.mocked(partitionArticleConflicts).mockResolvedValue({ fallback: [], inline: [file] } as never);

		await repoEvents.emit("conflicts-detected", {
			mutable: { mergeData: [file] } as never,
			repo: repo as never,
			sourceData: {} as never,
		});

		expect(partitionArticleConflicts).toHaveBeenCalledTimes(1);
		expect(partitionArticleConflicts).toHaveBeenCalledWith(expect.anything(), secondCatalog, expect.anything());
	});

	test("detaches listeners from the previous repository when a catalog switches repositories", async () => {
		const { catalog, catalogEvents, repoEvents: oldRepoEvents } = await setup();
		const newRepoEvents = createEventEmitter<RepositoryEvents>();
		const newGvcEvents = createEventEmitter<GitVersionControlEvents>();
		const newRepo = {
			conflictManifest: {
				apply: jest.fn(),
				getUnresolvedConflictRecords: jest.fn(),
				read: jest.fn(async () => ({ files: {}, operations: {}, version: 1 })),
				removeConflict: jest.fn(),
				setUnresolvedCount: jest.fn(),
			},
			events: newRepoEvents,
			getState: jest.fn(async () => ({
				inner: { value: "default" },
				resolveMerge: jest.fn(),
				saveState: jest.fn(),
			})),
			gvc: { events: newGvcEvents, resetCachedStatus: jest.fn() },
		};
		Object.assign(catalog, { repo: newRepo });
		await catalogEvents.emit("repository-set", { catalog });

		jest.mocked(partitionArticleConflicts).mockClear();
		const file = inlineFile("article.md");
		jest.mocked(partitionArticleConflicts).mockResolvedValue({ fallback: [], inline: [file] } as never);

		await oldRepoEvents.emit("conflicts-detected", {
			mutable: { mergeData: [file] } as never,
			repo: newRepo as never,
			sourceData: {} as never,
		});
		expect(partitionArticleConflicts).not.toHaveBeenCalled();

		await newRepoEvents.emit("conflicts-detected", {
			mutable: { mergeData: [file] } as never,
			repo: newRepo as never,
			sourceData: {} as never,
		});
		expect(partitionArticleConflicts).toHaveBeenCalledTimes(1);
	});

	test("resolves every unresolved article conflict through the repository event", async () => {
		const { catalog, conflictManifest, formatter, parser, parserContextFactory, repoEvents } = await setup();
		const editTree: JSONContent = {
			content: [
				{ attrs: { resolution: null }, type: "gitConflict" },
				{ attrs: { resolution: "mine" }, type: "gitConflict" },
			],
			type: "doc",
		};
		const parsedContent = { editTree: { type: "doc" } };
		const article = {
			events: { emit: jest.fn() },
			getContent: jest.fn().mockResolvedValue("conflicted"),
			parsedContent: { write: jest.fn(async (fn) => fn()) },
			ref: { path: new Path("docs/article.md") },
			type: ItemType.article,
			updateContent: jest.fn(),
		};
		Object.assign(catalog, {
			findItemByItemPath: jest.fn().mockReturnValue(article),
			getItemRefPath: (path: Path) => new Path(`docs/${path.value}`),
			props: { language: "ru" },
		});
		conflictManifest.getUnresolvedConflictRecords = jest
			.fn()
			.mockResolvedValue([{ path: "article.md", unresolvedCount: 1 }]);
		parser.editParse.mockResolvedValue(editTree);
		parser.parse.mockResolvedValue(parsedContent);
		formatter.render.mockResolvedValue("resolved");
		const parserContext = {};
		parserContextFactory.fromArticle.mockResolvedValue(parserContext);
		const contextualCatalog = {
			...catalog,
			ctx: { contentLanguage: "ru" },
			props: { language: "ru" },
		} as never;

		await repoEvents.emit("resolve-git-conflicts", {
			catalog: contextualCatalog,
			resolution: "incoming",
		});

		expect(editTree.content).toEqual([
			{ attrs: { resolution: "incoming" }, type: "gitConflict" },
			{ attrs: { resolution: "mine" }, type: "gitConflict" },
		]);
		expect(parserContextFactory.fromArticle).toHaveBeenCalledWith(article, contextualCatalog, expect.any(String));
		// The article's images and links register with its resources while it parses.
		expect(parser.editParse).toHaveBeenCalledWith("conflicted", parserContext);
		expect(formatter.render).toHaveBeenCalledWith(editTree, parserContext);
		expect(article.updateContent).toHaveBeenCalledWith("resolved");
		expect(parser.parse).toHaveBeenCalledWith("conflicted", parserContext);
		expect(article.events.emit).toHaveBeenCalledWith("item-update-content", { item: article });
	});

	test("restores missing deletedByUs files before resolving articles so earlier files write to reloaded instances", async () => {
		const { catalog, conflictManifest, repo, repoEvents } = await setup();
		const oldFirst = {
			events: { emit: jest.fn() },
			getContent: async () => MERGED_MARKDOWN,
			parsedContent: { write: jest.fn() },
			setMergedProps: jest.fn(),
			type: ItemType.article,
			updateContent: jest.fn(),
		};
		const newFirst = {
			events: { emit: jest.fn() },
			getContent: async () => MERGED_MARKDOWN,
			parsedContent: { write: jest.fn() },
			setMergedProps: jest.fn(),
			type: ItemType.article,
			updateContent: jest.fn(),
		};
		const restoredSecond = {
			events: { emit: jest.fn() },
			type: ItemType.article,
		};
		let updated = false;
		const write = jest.fn(async () => undefined);
		Object.assign(repo, { fileProvider: { write }, path: new Path("repo") });
		Object.assign(conflictManifest, {
			readSnapshot: jest.fn(async () => ({ content: "# Restored\n", kind: "available" })),
		});
		Object.assign(catalog, {
			findItemByItemPath: (p: Path) => {
				if (p.value === "first.md") return updated ? newFirst : oldFirst;
				if (p.value === "deleted.md") return updated ? restoredSecond : null;
				return null;
			},
			update: jest.fn(async () => {
				updated = true;
				return catalog;
			}),
		});

		const firstFile = inlineFile("first.md");
		const deletedFile = inlineFile("deleted.md", { mineFallback: null });
		jest.mocked(partitionArticleConflicts).mockResolvedValue({
			fallback: [],
			inline: [firstFile, deletedFile],
		} as never);
		jest.mocked(ingestArticleConflict).mockResolvedValue({
			conflicts: 1,
			doc: { type: "doc" },
			mineFrom: "disk",
			minePropsFrom: "disk",
			properties: [],
			props: { title: "First" },
			unionedProperties: [],
		} as never);

		await repoEvents.emit("conflicts-detected", {
			mutable: { mergeData: [firstFile, deletedFile] } as never,
			repo: repo as never,
			sourceData: {} as never,
		});

		expect(oldFirst.updateContent).not.toHaveBeenCalled();
		expect(newFirst.updateContent).toHaveBeenCalledWith(MERGED_MARKDOWN);
		expect(newFirst.setMergedProps).toHaveBeenCalledWith({ title: "First" });
	});

	test("restores pre-existing properties when rolling back a failed article write", async () => {
		const { catalog, conflictManifest, repo, repoEvents } = await setup();
		const failingArticle = {
			events: { emit: jest.fn() },
			getContent: async () => MERGED_MARKDOWN,
			parsedContent: { write: jest.fn() },
			setMergedProps: jest.fn(),
			type: ItemType.article,
			updateContent: jest.fn(async () => {
				throw new Error("disk full");
			}),
		};
		Object.assign(catalog, { findItemByItemPath: () => failingArticle });
		const existingRecord = {
			base: { oid: "base:doc.md", path: "doc.md" },
			incoming: { oid: "inc:doc.md", path: "doc.md" },
			incomingCommit: INCOMING_COMMIT,
			mineFallback: { oid: "mine:doc.md", path: "doc.md" },
			operationId: "op1",
			path: "doc.md",
			properties: [],
			unresolvedCount: 1,
		};
		conflictManifest.read.mockResolvedValue({ files: { "doc.md": existingRecord }, operations: {}, version: 1 });
		const file = inlineFile("doc.md");
		jest.mocked(partitionArticleConflicts).mockResolvedValue({ fallback: [], inline: [file] } as never);
		jest.mocked(ingestArticleConflict).mockResolvedValue({
			conflicts: 1,
			doc: { type: "doc" },
			mineFrom: "disk",
			minePropsFrom: "disk",
			properties: [{ incoming: "B", key: "title", mine: "A" }],
			props: { title: "A" },
			unionedProperties: [],
		} as never);

		const mutable = { mergeData: [file] };
		await repoEvents.emit("conflicts-detected", {
			mutable: mutable as never,
			repo: repo as never,
			sourceData: {} as never,
		});

		expect(mutable.mergeData).toEqual([file]);
		expect(conflictManifest.apply).toHaveBeenLastCalledWith({
			properties: [{ path: "doc.md", properties: [] }],
			resolved: ["doc.md"],
		});
	});

	test("delegates discard reset to RepositoryStateProvider.discardConflicts", async () => {
		const { gvcEvents, repo } = await setup();
		const discardConflicts = jest.fn(async () => undefined);
		repo.getState.mockResolvedValue({
			discardConflicts,
			inner: { data: { conflictFiles: [{ path: "agent.md" }] }, value: "stashConflict" },
			resolveMerge: jest.fn(),
			saveState: jest.fn(),
		} as never);

		const paths = [new Path("agent.md")];
		await gvcEvents.emit("reset", { paths, reason: "discard" });

		expect(discardConflicts).toHaveBeenCalledWith(paths);
	});
	test("keeps a conflict inline when its article appears during an unavailable snapshot read", async () => {
		const { catalog, conflictManifest, repo, repoEvents } = await setup();
		let present = false;
		Object.assign(catalog, { findItemByItemPath: () => (present ? article : null) });
		conflictManifest.readSnapshot.mockImplementation(async () => {
			present = true;
			return { kind: "unavailable" };
		});
		const file = inlineFile("article.md", { mineFallback: null });
		jest.mocked(partitionArticleConflicts).mockResolvedValue({ fallback: [], inline: [file] } as never);
		const mutable = { mergeData: [file] };
		await repoEvents.emit("conflicts-detected", {
			mutable: mutable as never,
			repo: repo as never,
			sourceData: {} as never,
		});
		expect(mutable.mergeData).toEqual([]);
		expect(conflictManifest.apply).toHaveBeenCalledWith({
			upsert: [expect.objectContaining({ path: file.path, unresolvedCount: 1 })],
		});
	});

	test("uses the replacement catalog after restoring every missing article before ingest", async () => {
		const { catalog, conflictManifest, repo, repoEvents } = await setup();
		const files = [inlineFile("first.md", { mineFallback: null }), inlineFile("second.md", { mineFallback: null })];
		conflictManifest.readSnapshot.mockResolvedValue({ kind: "available", content: MERGED_MARKDOWN });
		const resolved = { ...catalog, findItemByItemPath: () => article } as unknown as Catalog;
		const reload = jest.fn(async () => resolved);
		const reloaded = { ...catalog, findItemByItemPath: () => null, update: reload } as unknown as Catalog;
		const initialUpdate = jest.fn(async () => reloaded);
		Object.assign(catalog, { findItemByItemPath: () => null, update: initialUpdate });
		jest.mocked(partitionArticleConflicts).mockResolvedValue({ fallback: [], inline: [...files] } as never);
		const mutable = { mergeData: files };
		await repoEvents.emit("conflicts-detected", {
			mutable: mutable as never,
			repo: repo as never,
			sourceData: {} as never,
		});
		expect(jest.mocked(partitionArticleConflicts).mock.lastCall?.[1]).toBe(reloaded);
		expect(initialUpdate).toHaveBeenCalledTimes(1);
		expect(reload).toHaveBeenCalledTimes(1);
		expect(repo.fileProvider.write.mock.calls).toEqual(
			files.map(({ path }) => [new Path("catalog").join(new Path(path)), MERGED_MARKDOWN]),
		);
		expect(conflictManifest.apply).toHaveBeenCalledWith({
			upsert: files.map(({ path }) => expect.objectContaining({ path, unresolvedCount: 1 })),
		});
		expect(mutable.mergeData).toEqual([]);
	});

	test("creates a private parser context for each side of an ingested conflict", async () => {
		const { catalog, parser, repoEvents } = await setup();
		const file = inlineFile("article.md");
		jest.mocked(partitionArticleConflicts).mockResolvedValue({ fallback: [], inline: [file] } as never);
		jest.mocked(ingestArticleConflict).mockImplementation(async (_text, _record, _manifest, parse) => {
			await parse("base");
			await parse("mine");
			await parse("incoming");
			return null;
		});
		await repoEvents.emit("conflicts-detected", {
			mutable: { mergeData: [file] } as never,
			repo: catalog.repo,
			sourceData: {} as never,
		});
		expect(parser.editParse).toHaveBeenCalledTimes(3);
		expect(parser.editParse.mock.calls[0][1]).not.toBe(parser.editParse.mock.calls[1][1]);
		expect(parser.editParse.mock.calls[1][1]).not.toBe(parser.editParse.mock.calls[2][1]);
	});

	test("resolves repository state when every inline conflict settles with zero unresolved markers", async () => {
		const { catalog, formatter, repo, repoEvents } = await setup();
		formatter.render.mockResolvedValue("Cleanly merged article body.");
		const sourceData = { userName: "Test" } as never;
		const resolveMerge = jest.fn();
		const saveState = jest.fn();
		repo.getState.mockResolvedValue({
			inner: { data: { conflictFiles: [{ path: "article.md" }] }, value: "stashConflict" },
			resolveMerge,
			saveState,
		} as never);
		(ingestArticleConflict as jest.Mock).mockResolvedValue({
			conflicts: 0,
			doc: { content: [], type: "doc" },
			mineFrom: "working-copy",
			minePropsFrom: "working-copy",
			properties: [],
			props: {},
			unionedProperties: [],
		});
		const file = inlineFile("article.md");
		jest.mocked(partitionArticleConflicts).mockResolvedValue({
			fallback: [],
			inline: [file],
		} as never);
		const mutable = { mergeData: [file] };

		await repoEvents.emit("conflicts-detected", {
			mutable: mutable as never,
			repo: catalog.repo,
			sourceData,
		});

		expect(saveState).toHaveBeenCalledWith(expect.objectContaining({ data: { conflictFiles: [] } }));
		expect(resolveMerge).toHaveBeenCalledWith([], sourceData);
		expect(repo.gvc.resetCachedStatus).toHaveBeenCalledTimes(1);
		expect(mutable.mergeData).toEqual([]);
	});
});
