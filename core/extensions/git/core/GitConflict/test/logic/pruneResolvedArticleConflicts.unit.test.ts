import { ItemType } from "@core/FileStructue/Item/ItemType";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import pruneResolvedArticleConflicts from "../../logic/pruneResolvedArticleConflicts";

test("removes only conflict records whose article no longer contains an unresolved node", async () => {
	const apply = jest.fn();
	const articles = new Map([
		[
			"resolved.md",
			{ getContent: async () => "resolved", ref: { path: { value: "resolved.md" } }, type: ItemType.article },
		],
		[
			"also-resolved.md",
			{
				getContent: async () => "resolved",
				ref: { path: { value: "also-resolved.md" } },
				type: ItemType.article,
			},
		],
		[
			"unresolved.md",
			{ getContent: async () => "unresolved", ref: { path: { value: "unresolved.md" } }, type: ItemType.article },
		],
		[
			"broken.md",
			{ getContent: async () => "broken", ref: { path: { value: "broken.md" } }, type: ItemType.article },
		],
		[
			"space/_index.md",
			{
				getContent: async () => "resolved",
				ref: { path: { value: "space/_index.md" } },
				type: ItemType.category,
			},
		],
	]);
	const catalog = {
		customProviders: {},
		findItemByItemPath: (path: { value: string }) => articles.get(path.value),
		getItemRefPath: (path: { value: string }) => path,
		repo: {
			fileProvider: { exists: async () => true },
			path: { join: (path: { value: string }) => path },
			conflictManifest: {
				read: async () => ({
					files: {
						"also-resolved.md": { properties: [] },
						"broken.md": { properties: [] },
						"resolved.md": { properties: [] },
						"space/_index.md": { properties: [] },
						"unresolved.md": { properties: [] },
					},
				}),
				apply,
			},
		},
	} as never;
	const parser = {
		editParse: async (content: string) => {
			if (content === "broken") throw new Error("cannot parse");
			return content === "unresolved"
				? { content: [{ attrs: { resolution: null }, type: "gitConflict" }], type: "doc" }
				: { content: [{ type: "paragraph" }], type: "doc" };
		},
	} as unknown as MarkdownParser;

	await pruneResolvedArticleConflicts(catalog, (_article, markdown) => parser.editParse(markdown));

	expect(apply).toHaveBeenCalledTimes(1);
	expect(apply).toHaveBeenCalledWith({ resolved: ["also-resolved.md", "resolved.md", "space/_index.md"] });
});

// A record can outlive its file: the article is deleted or moved while the operation is open, and
// what is left keeps the catalog marked as conflicted with nothing to open.
test("removes a record whose file is gone, and keeps the one a deletion is still about", async () => {
	const apply = jest.fn();
	const present = new Set(["here.md"]);
	const catalog = {
		customProviders: {},
		findItemByItemPath: () => null,
		getItemRefPath: (path: { value: string }) => path,
		repo: {
			conflictManifest: {
				apply,
				read: async () => ({
					files: {
						"gone.md": { properties: [], unresolvedCount: 1 },
						"here.md": { properties: [], unresolvedCount: 1 },
						"let-go.md": {
							base: { oid: "base", path: "let-go.md" },
							incoming: null,
							mineFallback: { oid: "mine", path: "let-go.md" },
							properties: [],
							unresolvedCount: 1,
						},
					},
				}),
			},
			fileProvider: { exists: async (path: { value: string }) => present.has(path.value) },
			path: { join: (path: { value: string }) => path },
		},
	} as never;
	const parser = { editParse: async () => ({ content: [], type: "doc" }) } as unknown as MarkdownParser;

	await pruneResolvedArticleConflicts(catalog, (_article, markdown) => parser.editParse(markdown));

	expect(apply).toHaveBeenCalledWith({ resolved: ["gone.md"] });
});

test("removes records counted as resolved without loading or parsing their articles", async () => {
	const apply = jest.fn();
	const findItemByItemPath = jest.fn(() => {
		throw new Error("must not load resolved articles");
	});
	const catalog = {
		customProviders: {},
		findItemByItemPath,
		getItemRefPath: (path: { value: string }) => path,
		repo: {
			fileProvider: { exists: async () => true },
			path: { join: (path: { value: string }) => path },
			conflictManifest: {
				apply,
				read: async () => ({ files: { "resolved.md": { properties: [], unresolvedCount: 0 } } }),
			},
		},
	} as never;
	const parser = { editParse: jest.fn() } as unknown as MarkdownParser;

	await pruneResolvedArticleConflicts(catalog, (_article, markdown) => parser.editParse(markdown));

	expect(findItemByItemPath).not.toHaveBeenCalled();
	expect(parser.editParse).not.toHaveBeenCalled();
	expect(apply).toHaveBeenCalledWith({ resolved: ["resolved.md"] });
});

test("checks independent unresolved articles concurrently and preserves manifest order", async () => {
	let releaseParses: () => void;
	const parsesCanFinish = new Promise<void>((resolve) => {
		releaseParses = resolve;
	});
	const started: string[] = [];
	const articles = new Map(
		["first.md", "second.md", "third.md"].map((path) => [
			path,
			{ getContent: async () => path, ref: { path: { value: path } }, type: ItemType.article },
		]),
	);
	const apply = jest.fn();
	const catalog = {
		customProviders: {},
		findItemByItemPath: (path: { value: string }) => articles.get(path.value),
		getItemRefPath: (path: { value: string }) => path,
		name: "docs",
		repo: {
			fileProvider: { exists: async () => true },
			path: { join: (path: { value: string }) => path },
			conflictManifest: {
				apply,
				read: async () => ({
					files: {
						"first.md": { properties: [], unresolvedCount: 1 },
						"second.md": { properties: [], unresolvedCount: 1 },
						"third.md": { properties: [], unresolvedCount: 1 },
					},
				}),
			},
		},
	} as never;
	const parser = {
		editParse: async (content: string) => {
			started.push(content);
			await parsesCanFinish;
			return { content: [{ type: "paragraph" }], type: "doc" };
		},
	} as unknown as MarkdownParser;

	const pruning = pruneResolvedArticleConflicts(catalog, (_article, markdown) => parser.editParse(markdown));
	await new Promise((resolve) => setTimeout(resolve, 0));
	const startedBeforeRelease = [...started];
	releaseParses!();
	await pruning;

	expect(startedBeforeRelease).toHaveLength(3);
	expect(apply).toHaveBeenCalledWith({ resolved: ["first.md", "second.md", "third.md"] });
});

test("keeps a record whose body is clean while a property is still disputed", async () => {
	const apply = jest.fn();
	const catalog = {
		customProviders: {},
		findItemByItemPath: () => ({
			getContent: async () => "resolved",
			ref: { path: { value: "article.md" } },
			type: ItemType.article,
		}),
		getItemRefPath: (path: { value: string }) => path,
		repo: {
			fileProvider: { exists: async () => true },
			path: { join: (path: { value: string }) => path },
			conflictManifest: {
				apply,
				read: async () => ({
					files: {
						"article.md": {
							properties: [{ incoming: "Theirs", key: "title", mine: "Mine" }],
							unresolvedCount: 1,
						},
					},
				}),
			},
		},
	} as never;
	const parser = {
		editParse: async () => ({ content: [{ type: "paragraph" }], type: "doc" }),
	} as unknown as MarkdownParser;

	await pruneResolvedArticleConflicts(catalog, (_article, markdown) => parser.editParse(markdown));

	expect(apply).not.toHaveBeenCalled();
});

// An article the other side deleted carries no node to find: the record is the only thing saying the
// decision is still open, and pruning it would publish my version as if nobody had removed it.
test("keeps the record of an article the repository deleted", async () => {
	const apply = jest.fn();
	const catalog = {
		customProviders: {},
		findItemByItemPath: () => ({
			getContent: async () => "clean",
			ref: { path: { value: "deleted.md" } },
			type: ItemType.article,
		}),
		getItemRefPath: (path: { value: string }) => path,
		repo: {
			fileProvider: { exists: async () => true },
			path: { join: (path: { value: string }) => path },
			conflictManifest: {
				apply,
				read: async () => ({
					files: {
						"deleted.md": {
							base: { oid: "base", path: "deleted.md" },
							incoming: null,
							mineFallback: { oid: "mine", path: "deleted.md" },
							properties: [],
							unresolvedCount: 1,
						},
					},
				}),
			},
		},
	} as never;
	const parser = {
		editParse: async () => ({ content: [{ type: "paragraph" }], type: "doc" }),
	} as unknown as MarkdownParser;

	await pruneResolvedArticleConflicts(catalog, (_article, markdown) => parser.editParse(markdown));

	expect(apply).not.toHaveBeenCalled();
});
