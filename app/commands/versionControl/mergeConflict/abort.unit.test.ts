import { createEventEmitter } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { RepositoryEvents } from "@ext/git/core/Repository/Repository";
import abort from "./abort";

jest.mock("@ext/git/actions/MergeConflictHandler/logic/getCatalogMergeData", () => ({
	// biome-ignore lint/style/useNamingConvention: the marker jest needs to hand back an ES-module mock
	__esModule: true,
	default: jest.fn(async () => ({ ok: true })),
}));

const siblings = () => {
	const resolveArticleDispute = { do: jest.fn() };
	const resolveFileConflict = { do: jest.fn() };
	return {
		commands: { versionControl: { mergeConflict: { resolveArticleDispute, resolveFileConflict } } },
		resolveArticleDispute,
		resolveFileConflict,
	};
};

const mount = (files: Record<string, unknown>, restored: boolean, inner: unknown = { value: "default" }) => {
	const events = createEventEmitter<RepositoryEvents>();
	const read = jest.fn(async () => ({ files }));
	const deleteFile = jest.fn();
	const repo = {
		conflictManifest: { discardAll: jest.fn(), read },
		deref: { update: jest.fn() },
		events,
		fileProvider: { delete: deleteFile },
		getState: async () => ({ abortMerge: jest.fn(async () => restored), inner }),
		gvc: { add: jest.fn() },
		path: new Path("catalog"),
		resetCachedStatus: jest.fn(),
		noteSettledByConflicts: jest.fn(),
		storage: { getSourceName: jest.fn(async () => "origin") },
	};
	const catalog = {
		customProviders: {},
		deref: { update: jest.fn() },
		findItemByItemPath: (path: Path) => ({ ref: { path }, type: ItemType.article }),
		getItemRefPath: (path: Path) => path,
		name: "catalog",
		repo,
	};
	const { commands, resolveArticleDispute } = siblings();
	Reflect.set(abort, "_app", {
		rp: { getSourceData: jest.fn(() => ({})) },
		wm: { current: () => ({ getCatalog: async () => catalog, getFileStructure: () => ({}) }) },
	});
	Reflect.set(abort, "_commands", commands);
	return { deleteFile, repo, resolveArticleDispute };
};

// Nothing could be put back, so dropping the incoming side is the closest there is to the copy the
// sync started from — and the body is only one of the four things a conflict can be about.
test("answers the properties and the deletions as well when nothing could be put back", async () => {
	const files = {
		"guides/sync.md": { path: "guides/sync.md", properties: [{ key: "order" }] },
		"gone.md": {
			base: { oid: "base", path: "gone.md" },
			incoming: null,
			mineFallback: { oid: "mine", path: "gone.md" },
			path: "gone.md",
			properties: [],
		},
	};
	const { resolveArticleDispute } = mount(files, false);

	await abort.do({ catalogName: "catalog", ctx: {} as never });

	expect(resolveArticleDispute.do).toHaveBeenCalledWith(
		expect.objectContaining({ dispute: { key: "order", kind: "property" }, side: "mine" }),
	);
	expect(resolveArticleDispute.do).toHaveBeenCalledWith(
		expect.objectContaining({ dispute: { kind: "deletion" }, side: "mine" }),
	);
});

test("takes the article my side deleted off the disk before staging what is left", async () => {
	const files = {
		"gone.md": { deleteOnFinish: true, path: "gone.md", properties: [] },
	};
	const { deleteFile } = mount(files, false);

	await abort.do({ catalogName: "catalog", ctx: {} as never });

	expect(deleteFile).toHaveBeenCalledWith(new Path("catalog/gone.md"));
});

test("leaves a restored working copy alone", async () => {
	const { resolveArticleDispute } = mount({ "a.md": { path: "a.md", properties: [{ key: "order" }] } }, true);

	await abort.do({ catalogName: "catalog", ctx: {} as never });

	expect(resolveArticleDispute.do).not.toHaveBeenCalled();
});

test("does not stage the files of a conflict the abort raised again", async () => {
	const files = { "a.md": { path: "a.md", properties: [] }, "b.md": { path: "b.md", properties: [] } };
	const rearmed = { data: { conflictFiles: [{ path: "a.md" }] }, value: "stashConflict" };
	const { repo } = mount(files, true, rearmed);

	await abort.do({ catalogName: "catalog", ctx: {} as never });

	expect(repo.gvc.add).toHaveBeenCalledWith([new Path("b.md")], true);
});

test("restores untracked relocated companion resources back to their original path on abort", async () => {
	const files = {
		"nested/dir/article.md": {
			path: "nested/dir/article.md",
			properties: [],
			relocatedResources: [{ from: "dir/local.webp", to: "nested/dir/local.webp" }],
		},
	};
	const { repo } = mount(files, true);
	const existing = new Set(["catalog/nested/dir/local.webp"]);
	const move = jest.fn(async (from: Path, to: Path) => {
		existing.delete(from.value);
		existing.add(to.value);
	});
	const mkdir = jest.fn(async () => undefined);
	Object.assign(repo.fileProvider, {
		exists: jest.fn(async (path: Path) => existing.has(path.value)),
		mkdir,
		move,
	});

	await abort.do({ catalogName: "catalog", ctx: {} as never });

	expect(move).toHaveBeenCalledWith(new Path("catalog/nested/dir/local.webp"), new Path("catalog/dir/local.webp"));
});

test("deletes materialized incoming resources on abort", async () => {
	const files = {
		"nested/dir/article.md": {
			materializedResources: ["nested/dir/incoming.webp"],
			path: "nested/dir/article.md",
			properties: [],
		},
	};
	const { deleteFile, repo } = mount(files, true);
	const existing = new Set(["catalog/nested/dir/incoming.webp"]);
	Object.assign(repo.fileProvider, {
		exists: jest.fn(async (path: Path) => existing.has(path.value)),
	});

	await abort.do({ catalogName: "catalog", ctx: {} as never });

	expect(deleteFile).toHaveBeenCalledWith(new Path("catalog/nested/dir/incoming.webp"));
});
