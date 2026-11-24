import { createEventEmitter } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import type { FsEventDto } from "@ext/Watchers/FsEvent";
import { handleBroadcastFsEvents } from "@ext/Watchers/FsEventsHandler";
import type { CatalogFsChanged, Workspace, WorkspaceEvents } from "@ext/workspace/Workspace";

// Catalogs that were never loaded: only the base path and the repository matter to routing.
const entry = (basePath: string, repositoryState?: string) => ({
	name: basePath,
	get basePath() {
		return new Path(basePath);
	},
	repo: {
		resetCachedStatus: jest.fn(),
		peekState: async () => ({ value: repositoryState ?? "default" }),
	},
	upgrade: () => null,
	toCatalogRelativePath: BaseCatalog.prototype.toCatalogRelativePath,
});

type Entry = ReturnType<typeof entry>;

const workspaceOf = (catalogs: Entry[]) => {
	const events = createEventEmitter<WorkspaceEvents>();
	const workspace = { getAllCatalogs: () => new Map(catalogs.map((c) => [c.name, c])), events };
	return { workspace: workspace as unknown as Workspace, events };
};

const route = async (catalogs: Entry[], fsEvents: FsEventDto[]) => {
	const { workspace, events } = workspaceOf(catalogs);
	const received: CatalogFsChanged[] = [];
	const token = events.on("catalog-fs-changed", (change) => {
		received.push(change);
	});

	await handleBroadcastFsEvents(workspace, fsEvents);

	events.off(token);
	return received
		.map(({ catalogName, events }) => [catalogName, events.map((e) => e.relPath)])
		.sort(([a], [b]) => String(a).localeCompare(String(b)));
};

const modified = (relPath: string): FsEventDto => ({ relPath, kind: { type: "modified" } });

describe("catalog owning an fs event", () => {
	test("a file of a nested catalog belongs to it alone, not to the catalog around it", async () => {
		expect(await route([entry("a"), entry("a/b")], [modified("a/b/x.md"), modified("a/y.md")])).toEqual([
			["a", ["a/y.md"]],
			["a/b", ["a/b/x.md"]],
		]);
	});

	test("a catalog does not own a sibling whose name starts like its own", async () => {
		expect(await route([entry("a"), entry("ab")], [modified("ab/x.md")])).toEqual([["ab", ["ab/x.md"]]]);
	});

	test("a move between catalogs reaches both of them", async () => {
		const moved: FsEventDto = { relPath: "a/x.md", kind: { type: "renamed", from: "a/b/x.md" } };

		expect(await route([entry("a"), entry("a/b")], [moved])).toEqual([
			["a", ["a/x.md"]],
			["a/b", ["a/x.md"]],
		]);
	});

	test("a large batch over many catalogs is routed without comparing every event to every catalog", async () => {
		const catalogs = Array.from({ length: 300 }, (_, i) => entry(`catalog-${i}`));
		const events = Array.from({ length: 20_000 }, (_, i) => modified(`catalog-${i % 300}/dir/file-${i}.md`));

		const basePathReads = catalogs.map((catalog) => jest.spyOn(catalog, "basePath", "get"));

		const routed = await route(catalogs, events);

		const comparisons = basePathReads.reduce((sum, reads) => sum + reads.mock.calls.length, 0);

		expect(routed).toHaveLength(300);
		expect(comparisons).toBeLessThan(events.length * 3);
	});
});

describe("notifying the subscribers of a catalog", () => {
	test("skips a catalog in the middle of a checkout or a sync, and keeps its cached status", async () => {
		const syncing = entry("a", "syncing");
		const idle = entry("b");

		expect(await route([syncing, idle], [modified("a/x.md"), modified("b/x.md")])).toEqual([["b", ["b/x.md"]]]);
		expect(syncing.repo.resetCachedStatus).not.toHaveBeenCalled();
		expect(idle.repo.resetCachedStatus).toHaveBeenCalled();
	});

	test("does not wait for a subscriber, nor fail when one throws", async () => {
		const { workspace, events } = workspaceOf([entry("a"), entry("b")]);
		const hanging = events.on("catalog-fs-changed", () => new Promise<void>(() => {}));
		const throwing = events.on("catalog-fs-changed", () => {
			throw new Error("subscriber failed");
		});

		await expect(handleBroadcastFsEvents(workspace, [modified("a/x.md"), modified("b/x.md")])).resolves.toBe(
			undefined,
		);

		events.off(hanging);
		events.off(throwing);
	});
});
