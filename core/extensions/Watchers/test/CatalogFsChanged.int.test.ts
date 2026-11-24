import ApplicationCache from "@app/cache/ApplicationCache";
import { getConfig } from "@app/config/AppConfig";
import { BroadcastChannel as NodeBroadcastChannel } from "worker_threads";

// jsdom has no BroadcastChannel; Node's one delivers between instances of the same process, as tabs of one origin do.
if (typeof globalThis.BroadcastChannel === "undefined") {
	(globalThis as unknown as { BroadcastChannel: typeof BroadcastChannel }).BroadcastChannel =
		NodeBroadcastChannel as unknown as typeof BroadcastChannel;
}

import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import getApp from "@app/web/app";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import type Repository from "@ext/git/core/Repository/Repository";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type { FsEventDto } from "@ext/Watchers/FsEvent";
import { listenBroadcastFsEvents } from "@ext/Watchers/FsEventBroadcastListener";
import { EMPTY_FS_HANDLE_RESULT, handleFsEvents } from "@ext/Watchers/FsEventsHandler";
import { PendingSelfWrites } from "@ext/Watchers/PendingSelfWrites";
import type { CatalogFsChanged, Workspace } from "@ext/workspace/Workspace";
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";

process.env.ROOT_PATH = resolve(__dirname, "CatalogFsChanged_tests");
const OTHER_ROOT = resolve(__dirname, "CatalogFsChanged_other_root");

const p = (s: string) => new Path(s);
const dfp = new DiskFileProvider(p(process.env.ROOT_PATH));
const otherRootDfp = new DiskFileProvider(p(OTHER_ROOT));

const catalogRoot = (title: string) => `title: ${title}\nurl: ${title}\n`;
const article = (title: string) => `---\ntitle: ${title}\n---\n\nbody`;
const author = { sourceType: SourceType.git, userEmail: "test@example.com", userName: "test" };

let app: Application;
let workspace: Workspace;
let received: CatalogFsChanged[];
let stopListening: (() => void) | undefined;

const setupApp = async () => {
	delete global.app;
	delete global.commands;
	delete global.config;
	getConfig().isReadOnly = false;
	app = await getApp();
	workspace = app.wm.maybeCurrent();
	received = [];
	const token = workspace.events.on("catalog-fs-changed", (change) => {
		received.push(change);
	});
	return () => workspace.events.off(token);
};

// Resolves once a change touching `relPath` has reached the subscriber.
const changeOf = (relPath: string) =>
	new Promise<CatalogFsChanged>((done) => {
		const token = workspace.events.on("catalog-fs-changed", (change) => {
			if (!change.events.some((e) => e.relPath === relPath)) return;
			workspace.events.off(token);
			done(change);
		});
	});

const statusPaths = async (repo: Repository) => (await repo.status()).map((s) => s.path.value).sort();

// Marks from this process stand for writes of this tab; another tab's writes arrive unmarked.
const writeFromAnotherTab = async (write: () => Promise<void>) => {
	await write();
	PendingSelfWrites.clearAll();
};

const desktopEvents = (events: FsEventDto[], openCatalog: string) =>
	handleFsEvents({
		ctx: new TestContext(),
		catalogName: openCatalog,
		events,
		workspace,
		sitePresenterFactory: app.sitePresenterFactory,
	});

describe("catalog-fs-changed", () => {
	let unsubscribe: () => void;

	beforeEach(async () => {
		await dfp.delete(p("."));
		await otherRootDfp.delete(p("."));
		await RepositoryProvider.resetRepo();
		await dfp.write(p("alpha/.doc-root.yaml"), catalogRoot("alpha"));
		await dfp.write(p("alpha/a.md"), article("A"));
		await dfp.write(p("beta/.doc-root.yaml"), catalogRoot("beta"));
		await dfp.write(p("beta/kept.md"), article("Kept"));
		await dfp.write(p("beta/doomed.md"), article("Doomed"));

		const git = new GitCommands(dfp, p("beta"));
		await git.init(author);
		await git.add();
		await git.commit("init", author);

		PendingSelfWrites.clearAll();
		unsubscribe = await setupApp();
	});

	afterEach(async () => {
		stopListening?.();
		stopListening = undefined;
		unsubscribe();
		await dfp.delete(p("."));
		await otherRootDfp.delete(p("."));
	});

	afterAll(() => {
		delete global.app;
		delete global.commands;
		delete global.config;
	});

	describe("desktop watcher", () => {
		test("an edit in a loaded catalog reaches its subscriber while another catalog is open, and its status is recomputed", async () => {
			await workspace.getContextlessCatalog("alpha");
			const beta = await workspace.getContextlessCatalog("beta");
			expect(await beta.repo.status(false)).toEqual([]);

			await writeFromAnotherTab(() => dfp.write(p("beta/fresh.md"), article("Fresh")));
			expect(await beta.repo.status()).toEqual([]);

			const event: FsEventDto = { relPath: "beta/fresh.md", kind: { type: "created" } };
			await desktopEvents([event], "alpha");

			expect(received).toEqual([{ catalogName: "beta", events: [event] }]);
			expect(await statusPaths(beta.repo)).toEqual(["fresh.md"]);
		});

		test("a catalog that was never loaded is notified and its status recomputed without loading it", async () => {
			const entry = workspace.getAllCatalogs().get("beta");
			expect(entry.upgrade("catalog")).toBeNull();
			expect(await entry.repo.status(false)).toEqual([]);

			await writeFromAnotherTab(() => dfp.write(p("beta/fresh.md"), article("Fresh")));
			const event: FsEventDto = { relPath: "beta/fresh.md", kind: { type: "created" } };
			await desktopEvents([event], "alpha");

			expect(received).toEqual([{ catalogName: "beta", events: [event] }]);
			expect(workspace.getAllCatalogs().get("beta").upgrade("catalog")).toBeNull();
			expect(await statusPaths(entry.repo)).toEqual(["fresh.md"]);
		});

		test("the open catalog's own subscriber is notified too, and nobody hears about files outside catalogs", async () => {
			await workspace.getContextlessCatalog("beta");
			const inBeta: FsEventDto = { relPath: "beta/kept.md", kind: { type: "modified" } };
			const outside: FsEventDto = { relPath: "loose.md", kind: { type: "modified" } };

			await desktopEvents([inBeta, outside], "beta");

			expect(received).toEqual([{ catalogName: "beta", events: [inBeta] }]);
		});

		test("a rescan reaches every catalog", async () => {
			const rescan: FsEventDto = { relPath: "", kind: { type: "rescan" } };

			await desktopEvents([rescan], "alpha");

			expect(received.map((c) => c.catalogName).sort()).toEqual(["alpha", "beta"]);
		});
	});

	describe("a catalog whose repository is busy or unreadable", () => {
		const stateFile = () => resolve(process.env.ROOT_PATH, "beta/.git/gramax/state.json");
		const rescan: FsEventDto = { relPath: "", kind: { type: "rescan" } };

		// What an interrupted sync leaves behind: the edit put aside in a Gramax stash and the state file
		// saying so. Opening the catalog would replay the stash; no fs event may do it for a catalog never opened.
		const interruptedSync = async () => {
			await dfp.write(p("beta/kept.md"), article("Put aside"));
			const betaGvc = new GitVersionControl(p("beta"), dfp);
			const stash = await new WorkdirRepository(p("beta"), dfp, betaGvc, null, new ApplicationCache()).stash();
			const head = await new GitCommands(dfp, p("beta")).getHeadCommit();
			const state = {
				value: "syncing",
				data: { stashHash: stash.toString(), commitHeadBefore: head.toString() },
			};
			await dfp.write(p("beta/.git/gramax/state.json"), JSON.stringify(state));
			PendingSelfWrites.clearAll();
			return { betaGvc, state };
		};

		test("fs events and a rescan leave an interrupted sync of an unopened catalog as it is", async () => {
			const { betaGvc, state } = await interruptedSync();

			await desktopEvents(
				[
					{ relPath: "beta/fresh.md", kind: { type: "created" } },
					{ relPath: "beta/.git/gramax/state.json", kind: { type: "modified" } },
				],
				"alpha",
			);
			stopListening = listenBroadcastFsEvents(app.wm);
			const alphaChange = changeOf("alpha/a.md");
			await writeFromAnotherTab(() => dfp.write(p("beta/other.md"), article("Other tab")));
			await writeFromAnotherTab(() => dfp.write(p("beta/.git/gramax/state.json"), JSON.stringify(state)));
			await writeFromAnotherTab(() => dfp.write(p("alpha/a.md"), article("A again")));
			await alphaChange;
			await desktopEvents([rescan], "alpha");

			expect(JSON.parse(readFileSync(stateFile(), "utf-8"))).toEqual(state);
			expect(await betaGvc.listStashes()).toHaveLength(1);
			expect(readFileSync(resolve(process.env.ROOT_PATH, "beta/kept.md"), "utf-8")).toBe(article("Kept"));
			expect(workspace.getAllCatalogs().get("beta").upgrade("catalog")).toBeNull();
			expect(received.map((c) => c.catalogName)).not.toContain("beta");
		});

		test("the repository's own files reach no subscriber, and a rescan writes no state file", async () => {
			const own: FsEventDto = { relPath: "beta/.git/index", kind: { type: "modified" } };
			const article: FsEventDto = { relPath: "beta/kept.md", kind: { type: "modified" } };

			await desktopEvents([own, article, rescan], "alpha");

			expect(received.find((c) => c.catalogName === "beta").events).toEqual([article, rescan]);
			expect(existsSync(stateFile())).toBe(false);
		});

		test("the open catalog with a state file caught mid-write sits the batch out, and the others go on", async () => {
			await dfp.write(p("alpha/.git/gramax/state.json"), "{ not json");
			await dfp.write(p("alpha/new.md"), article("New"));
			PendingSelfWrites.clearAll();

			const result = await desktopEvents(
				[
					{ relPath: "alpha/new.md", kind: { type: "created" } },
					{ relPath: "beta/kept.md", kind: { type: "modified" } },
				],
				"alpha",
			);

			expect(result).toEqual(EMPTY_FS_HANDLE_RESULT);
			expect(received.map((c) => c.catalogName)).toEqual(["beta"]);
		});

		test("an unreadable state file costs only its own catalog its notification", async () => {
			await dfp.write(p("beta/.git/gramax/state.json"), "{ not json");
			await dfp.write(p("alpha/new.md"), article("New"));
			PendingSelfWrites.clearAll();

			const result = await desktopEvents(
				[
					{ relPath: "alpha/new.md", kind: { type: "created" } },
					{ relPath: "beta/kept.md", kind: { type: "modified" } },
				],
				"alpha",
			);

			expect(result.navChanged).toBe(true);
			expect(received.map((c) => c.catalogName)).toEqual(["alpha"]);
		});
	});

	describe("web broadcast", () => {
		beforeEach(() => {
			stopListening = listenBroadcastFsEvents(app.wm);
		});

		test("a delete in another tab reaches the subscriber and the status, and leaves this tab's tree alone", async () => {
			const beta = await workspace.getContextlessCatalog("beta");
			expect(await beta.repo.status(false)).toEqual([]);

			const change = changeOf("beta/doomed.md");
			await writeFromAnotherTab(() => dfp.delete(p("beta/doomed.md")));

			expect(await change).toEqual({
				catalogName: "beta",
				events: [{ relPath: "beta/doomed.md", kind: { type: "removed" } }],
			});
			// This tab may be typing into the article: a save must still find it, as it did before the listener.
			expect(await workspace.getContextlessCatalog("beta")).toBe(beta);
			expect(beta.findItemByItemPath(p("beta/doomed.md"))).toBeTruthy();
			expect(await statusPaths(beta.repo)).toEqual(["doomed.md"]);
		});

		test("this tab's own write reaches the subscriber and the status", async () => {
			const beta = await workspace.getContextlessCatalog("beta");
			expect(await beta.repo.status(false)).toEqual([]);

			const change = changeOf("beta/fresh.md");
			await dfp.write(p("beta/fresh.md"), article("Fresh"));

			expect((await change).catalogName).toBe("beta");
			expect(await statusPaths(beta.repo)).toEqual(["fresh.md"]);
		});

		test("writes under another file provider root are not routed to the workspace catalogs", async () => {
			await workspace.getContextlessCatalog("beta");

			await writeFromAnotherTab(() => otherRootDfp.write(p("beta/elsewhere.md"), article("Elsewhere")));
			const change = changeOf("beta/fresh.md");
			await writeFromAnotherTab(() => dfp.write(p("beta/fresh.md"), article("Fresh")));
			await change;

			const routed = received.flatMap((c) => c.events.map((e) => e.relPath));
			expect(routed).toContain("beta/fresh.md");
			expect(routed).not.toContain("beta/elsewhere.md");
		});
	});
});
