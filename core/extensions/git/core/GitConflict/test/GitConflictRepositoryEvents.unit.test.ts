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
	createPrivateParserContext: (context: unknown) => context,
}));

const MERGED_MARKDOWN = "<<<<<<< HEAD\nmine\n=======\nincoming\n>>>>>>> origin/master\n";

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
		read: jest.fn(async () => ({ files: { "article.md": { path: "article.md" } }, operations: {}, version: 1 })),
		removeConflict: jest.fn(),
		setUnresolvedCount: jest.fn(),
	};
	const repo = {
		conflictManifest,
		events: repoEvents,
		gvc: { events: gvcEvents, resetCachedStatus: jest.fn() },
		getState: jest.fn(async () => ({ inner: { value: "default" }, saveState: jest.fn() })),
	};
	const catalog = {
		basePath: new Path(basePath),
		events: catalogEvents,
		customProviders: {},
		findItemByItemPath: () => article,
		getItemRefPath: (path: Path) => path,
		props: { language: "en" },
		repo,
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
		const { catalog, repoEvents } = await setup();
		const inline = [{ path: "article.md" }];
		const fallback = [{ path: "image.png" }];
		const mutable = { mergeData: [...inline, ...fallback] };
		jest.mocked(partitionArticleConflicts).mockResolvedValue({ fallback, inline } as never);

		await repoEvents.emit("conflicts-detected", {
			mutable: mutable as never,
			repo: catalog.repo,
			sourceData: {} as never,
		});

		expect(pruneResolvedArticleConflicts).toHaveBeenCalledWith(catalog, expect.anything());
		expect(persistArticleConflicts).toHaveBeenCalledWith(inline, catalog.repo.conflictManifest);
		expect(mutable.mergeData).toEqual(fallback);
	});

	test("resolves repository state when every sync conflict can be shown inline", async () => {
		const { catalog, repo, repoEvents } = await setup();
		const sourceData = {} as never;
		const resolveMerge = jest.fn();
		repo.getState.mockResolvedValue({ inner: { value: "default" }, resolveMerge, saveState: jest.fn() } as never);
		jest.mocked(partitionArticleConflicts).mockResolvedValue({
			fallback: [],
			inline: [{ path: "article.md" }],
		} as never);
		const mutable = { mergeData: [{ path: "article.md" }] };

		await repoEvents.emit("conflicts-detected", {
			mutable: mutable as never,
			repo: catalog.repo,
			sourceData,
		});

		expect(resolveMerge).toHaveBeenCalledWith([], sourceData);
		expect(repo.gvc.resetCachedStatus).toHaveBeenCalledTimes(1);
		expect(mutable.mergeData).toEqual([]);
	});

	// The three-way merge settles every dispute on its own — the MR's "one-sided edits apply silently".
	// The record goes, but git still lists the path as conflicted until the state is told, and from then
	// on `getMergeData` opens the merge editor on a file without a marker in it.
	// Taking the record away takes the three frozen sides with it, and the article has not been written
	// yet: a failure in between would leave markers on disk with nothing left to open them with.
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
		jest.mocked(partitionArticleConflicts).mockResolvedValue({
			fallback: [],
			inline: [{ path: "article.md" }],
		} as never);

		await repoEvents.emit("conflicts-detected", {
			mutable: { mergeData: [{ path: "article.md" }] } as never,
			repo: catalog.repo,
			sourceData: {} as never,
		});

		expect(conflictManifest.removeConflict).not.toHaveBeenCalled();
		expect(conflictManifest.apply).toHaveBeenCalledWith({ resolved: ["article.md"] });
	});

	test("forgets an article the merge settled completely", async () => {
		const { catalog, formatter, repo, repoEvents } = await setup();
		// Nothing left in the body, so the written markdown carries no marker either.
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
		jest.mocked(partitionArticleConflicts).mockResolvedValue({
			fallback: [],
			inline: [{ path: "article.md" }],
		} as never);

		await repoEvents.emit("conflicts-detected", {
			mutable: { mergeData: [{ path: "article.md" }] } as never,
			repo: catalog.repo,
			sourceData: {} as never,
		});

		expect(saveState).toHaveBeenCalledWith(expect.objectContaining({ data: { conflictFiles: [] } }));
	});

	// One article goes inline, the one beside it cannot be parsed and falls back during the ingest. The
	// merge state is the merge editor's only way in: resolving it here leaves that file with its markers
	// and nothing to open them with.
	test("keeps the merge state when a file falls back during the ingest", async () => {
		const { catalog, repo, repoEvents } = await setup();
		const resolveMerge = jest.fn();
		repo.getState.mockResolvedValue({
			inner: { data: { conflictFiles: [] }, value: "stashConflict" },
			resolveMerge,
			saveState: jest.fn(),
		} as never);
		// `broken.md` has no frozen record, which is how an article the ingest cannot take looks here.
		jest.mocked(partitionArticleConflicts).mockResolvedValue({
			fallback: [],
			inline: [{ path: "broken.md" }, { path: "article.md" }],
		} as never);
		const mutable = { mergeData: [{ path: "broken.md" }, { path: "article.md" }] };

		await repoEvents.emit("conflicts-detected", {
			mutable: mutable as never,
			repo: catalog.repo,
			sourceData: {} as never,
		});

		expect(resolveMerge).not.toHaveBeenCalled();
		expect(mutable.mergeData).toEqual([{ path: "broken.md" }]);
	});

	test("keeps inline conflicts in the merge flow when their frozen data was not persisted", async () => {
		const { catalog, repo, repoEvents } = await setup();
		const inline = [{ path: "article.md" }];
		const mutable = { mergeData: [...inline] };
		jest.mocked(partitionArticleConflicts).mockResolvedValue({ fallback: [], inline } as never);
		jest.mocked(persistArticleConflicts).mockResolvedValue(false);

		await repoEvents.emit("conflicts-detected", {
			mutable: mutable as never,
			repo: catalog.repo,
			sourceData: {} as never,
		});

		expect(mutable.mergeData).toEqual(inline);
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
		jest.mocked(partitionArticleConflicts).mockResolvedValue({
			fallback: [],
			inline: [{ path: "article.md" }],
		} as never);

		await repoEvents.emit("conflicts-detected", {
			mutable: { mergeData: [{ path: "article.md" }] } as never,
			repo: catalog.repo,
			sourceData: {} as never,
		});

		expect(article.setMergedProps).toHaveBeenCalledWith({ description: "Theirs", title: "Mine" });
		// One block left in the body and one property left undecided make two things to decide.
		expect(conflictManifest.apply).toHaveBeenCalledWith({
			counts: [{ path: "article.md", unresolvedCount: 2 }],
			properties: [{ path: "article.md", properties: disputes }],
		});
	});

	test("takes the record away from an article it could not merge", async () => {
		const { catalog, conflictManifest, repoEvents } = await setup();
		(ingestArticleConflict as jest.Mock).mockResolvedValue(null);
		jest.mocked(partitionArticleConflicts).mockResolvedValue({
			fallback: [],
			inline: [{ path: "article.md" }],
		} as never);
		const mutable = { mergeData: [{ path: "article.md" }] };

		await repoEvents.emit("conflicts-detected", {
			mutable: mutable as never,
			repo: catalog.repo,
			sourceData: {} as never,
		});

		// It goes to the merge editor, which owns it from here: a record left behind would mark the
		// article as conflicted in a catalog whose conflict is being resolved elsewhere.
		// `resolved`, not `remove`: a dispute from an earlier round is still a decision the reader has
		// not made, and the frozen base goes with the record.
		expect(conflictManifest.apply).toHaveBeenCalledWith({ resolved: ["article.md"] });
		expect(mutable.mergeData).toEqual([{ path: "article.md" }]);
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
});
