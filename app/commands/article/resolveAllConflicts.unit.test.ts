import { createEventEmitter } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { RepositoryEvents } from "@ext/git/core/Repository/Repository";
import resolveAllConflicts from "./resolveAllConflicts";

const article = (path: string) => ({ ref: { path: new Path(path) }, type: ItemType.article });

const makeCatalog = (options: {
	events: ReturnType<typeof createEventEmitter<RepositoryEvents>>;
	files?: Record<string, unknown>;
	conflictFiles?: { path: string }[];
}) => ({
	customProviders: {},
	findItemByItemPath: (path: Path) => article(path.value),
	getItemRefPath: (path: Path) => new Path(`docs/${path.value}`),
	name: "docs",
	repo: {
		conflictManifest: { read: async () => ({ files: options.files ?? {} }) },
		events: options.events,
		getState: async () => ({
			inner: options.conflictFiles
				? { data: { conflictFiles: options.conflictFiles }, value: "stashConflict" }
				: { value: "default" },
		}),
	},
});

const run = (catalog: unknown, commands: unknown, resolution: "mine" | "incoming" = "incoming") => {
	Reflect.set(resolveAllConflicts, "_app", { wm: { current: () => ({ getCatalog: async () => catalog }) } });
	Reflect.set(resolveAllConflicts, "_commands", commands);
	return resolveAllConflicts.do({ catalogName: "docs", ctx: {} as never, resolution });
};

const siblings = () => {
	const resolveArticleDispute = { do: jest.fn() };
	const resolveFileConflict = { do: jest.fn() };
	return {
		commands: { versionControl: { mergeConflict: { resolveArticleDispute, resolveFileConflict } } },
		resolveArticleDispute,
		resolveFileConflict,
	};
};

test("delegates conflict resolution to the repository event", async () => {
	const events = createEventEmitter<RepositoryEvents>();
	const catalog = makeCatalog({ events });
	const handler = jest.fn();
	const token = events.on("resolve-git-conflicts", handler);

	await run(catalog, siblings().commands);

	expect(handler).toHaveBeenCalledWith({ catalog, resolution: "incoming" });
	events.off(token);
});

// The body is the only thing the event rewrites; a frontmatter dispute lives in the manifest alone.
test("answers every disputed property of every article", async () => {
	const events = createEventEmitter<RepositoryEvents>();
	const catalog = makeCatalog({
		events,
		files: {
			"guides/sync.md": { path: "guides/sync.md", properties: [{ key: "order" }, { key: "title" }] },
			"overview.md": { path: "overview.md", properties: [] },
		},
	});
	const { commands, resolveArticleDispute } = siblings();

	await run(catalog, commands, "mine");

	expect(resolveArticleDispute.do).toHaveBeenCalledTimes(2);
	expect(
		resolveArticleDispute.do.mock.calls.map(([args]) => [args.articlePath.value, args.dispute.key, args.side]),
	).toEqual([
		["docs/guides/sync.md", "order", "mine"],
		["docs/guides/sync.md", "title", "mine"],
	]);
});

// A file that is not an article has nowhere to put a marker: its conflict lives in the repository state.
test("answers every conflicted file that is not an article", async () => {
	const events = createEventEmitter<RepositoryEvents>();
	const catalog = makeCatalog({ conflictFiles: [{ path: ".gitignore" }, { path: "docs/logo.svg" }], events });
	const { commands, resolveFileConflict } = siblings();

	await run(catalog, commands, "mine");

	expect(resolveFileConflict.do.mock.calls.map(([args]) => [args.path, args.side])).toEqual([
		[".gitignore", "mine"],
		["docs/logo.svg", "mine"],
	]);
});

// Nothing in the file marks it: the frozen sides are the only record that the decision is open.
test("answers every article one side deleted", async () => {
	const events = createEventEmitter<RepositoryEvents>();
	const catalog = makeCatalog({
		events,
		files: {
			"guides/sync.md": { base: {}, incoming: {}, mineFallback: {}, path: "guides/sync.md", properties: [] },
			"operations/retiring.md": {
				base: {},
				incoming: null,
				mineFallback: {},
				path: "operations/retiring.md",
				properties: [],
			},
			"operations/settled.md": {
				base: {},
				deleteOnFinish: true,
				incoming: null,
				mineFallback: {},
				path: "operations/settled.md",
				properties: [],
			},
		},
	});
	const { commands, resolveArticleDispute } = siblings();

	await run(catalog, commands, "mine");

	expect(
		resolveArticleDispute.do.mock.calls.map(([args]) => [args.articlePath.value, args.dispute.kind, args.side]),
	).toEqual([["docs/operations/retiring.md", "deletion", "mine"]]);
});
