import ensure from "@app/commands/workspaceTools/ensure";
import getLink from "@app/commands/workspaceTools/getLink";
import getState from "@app/commands/workspaceTools/getState";
import getTree from "@app/commands/workspaceTools/getTree";
import reload from "@app/commands/workspaceTools/reload";
import TestContext from "@app/test/TestContext";
import * as AutoPull from "@core/AutoPull/AutoPull";
import { RustFs } from "@core/FileProvider/DiskFileProvider/DFPIntermediateCommands";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import LibGit2Commands from "@ext/git/core/GitCommands/LibGit2Commands";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import ScopedCatalogs from "@ext/git/core/ScopedCatalogs/ScopedCatalogs";
import t from "@ext/localization/locale/translate";
import cloneSubject from "@ext/storage/logic/cloneSubject";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { Workspace } from "@ext/workspace/Workspace";
import * as ensureTools from "../logic/ensureTools";
import ToolsRuntime from "../logic/ToolsRuntime";
import { TOOLS_FOLDER } from "../model/constants";
import ToolsFixture, { enabled, git, md, SERVED_GROUP, SKELETON, serveRepository } from "./toolsFixture";

const SERVED_NAME = "wt-gate";
const SERVED = `${SERVED_GROUP}/${SERVED_NAME}`;
const MOCK_SERVER = "localhost:8174";
const TOOLS = { ...SKELETON, "fragments/req.md": md("Requisites", "Requisites text\n\n![](./pic.png)") };
const DOCS = {
	"docs/.doc-root.yaml": "title: Docs\nsyntax: xml\n",
	"docs/a.md": md("A", '<fragment id="req" type="workspace" branch="master"/>'),
};

type Gate = { reached: Promise<void>; release: () => void; wait: () => Promise<void> };

const gate = (): Gate => {
	let reach: () => void;
	let release: () => void;
	const reached = new Promise<void>((resolve) => (reach = resolve));
	const released = new Promise<void>((resolve) => (release = resolve));
	return {
		reached,
		release,
		wait: () => {
			reach();
			return released;
		},
	};
};

/** Git calls on the tools repository, and reads of its trees, from whatever makes them while `recording` is on. */
const watchToolsFolder = (toolsFolder: string) => {
	const touched: string[] = [];
	const state = { recording: false };
	const record = (what: string, path: string | undefined) => {
		if (state.recording && path?.includes(toolsFolder)) touched.push(what);
	};
	const spyAll = <T extends object>(proto: T, label: string, pathOf: (self: unknown, args: unknown[]) => string) => {
		for (const name of Object.getOwnPropertyNames(proto)) {
			const original = proto[name as keyof T];
			if (name === "constructor" || typeof original !== "function") continue;
			jest.spyOn(proto, name as never).mockImplementation(function (this: unknown, ...args: unknown[]) {
				record(`${label}.${name}`, pathOf(this, args));
				return (original as (...a: unknown[]) => unknown).apply(this, args);
			} as never);
		}
	};
	spyAll(LibGit2Commands.prototype, "git", (self) => String(Reflect.get(self as object, "_repoPath")));
	spyAll(RustFs.prototype, "fs", (self) => {
		const scope = (self as RustFs).scope;
		return scope.kind === "git" ? scope.repo : undefined;
	});
	return { touched, state };
};

let fixture: ToolsFixture;
let stopServing: () => void;
const ctx = new TestContext();

const runtime = () => ToolsRuntime.find(fixture.current);

/** What the server does by itself, at init, on a new path, or on a read that finds nothing: clones what is missing. */
const serverEnsure = async () => {
	await ensureTools.ensureOnServer(runtime());
	return await runtime().state();
};

const shownFragment = async () => {
	const docs = await fixture.current.getContextlessCatalog("docs");
	const article = docs.findItemByItemPath<Article>(new Path("docs/a.md"));
	await article.parsedContent.write(() => null);
	await parseContent(article, docs, ctx, fixture.app.parser, fixture.app.parserContextFactory);
	return article.parsedContent.read((parsed) => JSON.stringify(parsed.editTree));
};

/** What a page of the workspace asks of the feature, all at once. */
const everythingThePageAsks = async () => {
	const repo = fixture.current.getAllCatalogs().get(SERVED_NAME)?.repo;
	await Promise.all([
		shownFragment(),
		getState.do({ ctx }),
		getTree.do({ ctx, type: "fragment" }),
		getLink.do({ ctx, type: "fragment", id: "req" }),
		runtime().reader.resolve("fragment", "req"),
		fixture.notify([{ relPath: `${TOOLS_FOLDER}/fragments/req.md`, kind: { type: "modified" } }]),
		repo?.events.emit("fetch", { repo, force: false, remoteHeadChanged: true }),
	]);
};

describe("While the workspace tools are cloned or loaded again", () => {
	beforeAll(async () => {
		stopServing = serveRepository(SERVED_NAME, TOOLS);
		fixture = new ToolsFixture({}, DOCS, "none");
		const onInit = jest.spyOn(ensureTools, "ensureOnServer").mockResolvedValue(undefined);
		const app = await fixture.start(SERVED, { enterpriseCloud: { url: `http://${MOCK_SERVER}` } }, "editor");
		onInit.mockRestore();
		for (const command of [ensure, reload, getState, getTree, getLink]) Reflect.set(command, "_app", app);
	});

	beforeEach(() => {
		jest.spyOn(AutoPull, "getWebhookSourceData").mockReturnValue({
			sourceType: SourceType.gitLab,
			domain: MOCK_SERVER,
			protocol: "http",
			token: "",
			userEmail: "autopull",
			userName: "autopull",
		} as never);
	});

	afterEach(() => {
		jest.restoreAllMocks();
		Reflect.deleteProperty(navigator, "locks");
	});

	afterAll(async () => {
		stopServing();
		await fixture.dispose();
	});

	test("nothing reads the tools folder until the clone is over, and the clone lands", async () => {
		const held = gate();
		const clone = GitCommands.prototype.clone;
		jest.spyOn(GitCommands.prototype, "clone").mockImplementation(async function (this: GitCommands, ...args) {
			await clone.apply(this, args);
			await held.wait();
		});
		const watch = watchToolsFolder(fixture.tools);

		const ensured = serverEnsure();
		await held.reached;
		watch.state.recording = true;
		await everythingThePageAsks();
		expect(await shownFragment()).toContain('"error"');
		expect(enabled(await getState.do({ ctx })).status).toBe("cloning");
		watch.state.recording = false;
		held.release();

		expect(watch.touched).toEqual([]);
		expect(await ensured).toMatchObject({ status: "ready", onDisk: true });
		expect("error" in (await getState.do({ ctx }))).toBe(false);
		expect(await shownFragment()).toContain("Requisites text");
	});

	test("a reload waits for the reads under way, reads nothing while it runs, and clones once", async () => {
		const held = gate();
		const scoped = ScopedCatalogs.prototype.getScopedCatalog;
		jest.spyOn(ScopedCatalogs.prototype, "getScopedCatalog").mockImplementation(async function (
			this: ScopedCatalogs,
			...args
		) {
			await held.wait();
			return scoped.apply(this, args);
		});
		const remove = jest.spyOn(Workspace.prototype, "removeCatalogByPath");
		const cloned = jest.spyOn(Workspace.prototype, "cloneCatalog");
		runtime().invalidatePublished(fixture.current.getAllCatalogs().get(SERVED_NAME).repo);

		const reading = runtime().reader.resolve("fragment", "req");
		await held.reached;
		const reloaded = reload.do({ ctx });
		const again = reload.do({ ctx });
		await new Promise((resolve) => setTimeout(resolve, 50));

		expect(remove).not.toHaveBeenCalled();
		expect(await runtime().reader.resolve("fragment", "req")).toBeNull();
		expect(enabled(await getState.do({ ctx })).status).toBe("cloning");

		held.release();
		expect((await reading).article.ref.path.value).toContain("fragments/req.md");
		expect(await reloaded).toMatchObject({ kind: "done", state: { status: "ready", onDisk: true } });
		expect(await again).toMatchObject({ kind: "done", state: { status: "ready", onDisk: true } });
		expect(remove).toHaveBeenCalledTimes(1);
		expect(cloned).toHaveBeenCalledTimes(1);
		expect(await shownFragment()).toContain("Requisites text");
	});

	test("takes up a clone made while its entry held no repository", async () => {
		await fixture.current.removeCatalogByPath(new Path(TOOLS_FOLDER), true);
		const onInit = jest.spyOn(ensureTools, "ensureOnServer").mockResolvedValue(undefined);
		await fixture.app.wm.setWorkspace(fixture.current.path());
		onInit.mockRestore();
		expect(enabled(await getState.do({ ctx })).onDisk).toBe(false);

		git(fixture.workspace, `clone -q http://${MOCK_SERVER}/${SERVED}.git ${TOOLS_FOLDER}`);
		await fixture.notify([{ relPath: "", kind: { type: "rescan" } }]);

		expect(await getState.do({ ctx })).toMatchObject({ status: "ready", onDisk: true });
		expect(await shownFragment()).toContain("Requisites text");
	});

	/** The tools folder is empty and the workspace read again; the init's own clone is kept from running. */
	const readAgainWithoutTools = async () => {
		await fixture.current.removeCatalogByPath(new Path(TOOLS_FOLDER), true);
		await readAgain();
	};

	const readAgain = async () => {
		const onInit = jest.spyOn(ensureTools, "ensureOnServer").mockResolvedValue(undefined);
		await fixture.app.wm.setWorkspace(fixture.current.path());
		onInit.mockRestore();
	};

	test("a clone that a workspace init overtook refreshes the pages of the new workspace", async () => {
		await readAgainWithoutTools();
		const held = gate();
		const clone = GitCommands.prototype.clone;
		jest.spyOn(GitCommands.prototype, "clone").mockImplementation(async function (this: GitCommands, ...args) {
			await clone.apply(this, args);
			await held.wait();
		});

		const ensured = serverEnsure();
		await held.reached;
		await readAgain();
		const docs = await fixture.current.getContextlessCatalog("docs");
		const article = docs.findItemByItemPath<Article>(new Path("docs/a.md"));
		await parseContent(article, docs, ctx, fixture.app.parser, fixture.app.parserContextFactory);
		expect(article.isParseStale()).toBe(false);

		held.release();
		await ensured;
		await runtime().invalidator.settle();

		expect(article.isParseStale()).toBe(true);
		expect(await shownFragment()).toContain("Requisites text");
	});

	test("a workspace init that comes before the clone has made the repository reads the tools once they land", async () => {
		await readAgainWithoutTools();
		const held = gate();
		const clone = GitCommands.prototype.clone;
		jest.spyOn(GitCommands.prototype, "clone").mockImplementation(async function (this: GitCommands, ...args) {
			await held.wait();
			return await clone.apply(this, args);
		});

		const ensured = serverEnsure();
		await held.reached;
		await readAgain();
		expect(fixture.current.getAllCatalogs().get(SERVED_NAME)?.props.isCloning).toBe(true);
		held.release();

		expect(await ensured).toMatchObject({ status: "ready", onDisk: true });
		expect(await runtime().reader.resolve("fragment", "req")).not.toBeNull();
		expect(await shownFragment()).toContain("Requisites text");
	});

	/**
	 * `navigator.locks` as a browser has it: one holder per name at a time, granted in a later task, as the real one
	 * grants it. `held` says how many callbacks run now.
	 */
	const installLocks = () => {
		const queues = new Map<string, Promise<unknown>>();
		const state = { held: 0 };
		const request = jest.fn((name: string, _options: unknown, run: () => Promise<unknown>) => {
			const granted = (queues.get(name) ?? Promise.resolve()).then(() => new Promise((r) => setTimeout(r, 0)));
			const result = granted.then(async () => {
				state.held++;
				try {
					return await run();
				} finally {
					state.held--;
				}
			});
			queues.set(
				name,
				result.catch(() => undefined),
			);
			return result;
		});
		Object.defineProperty(navigator, "locks", { value: { request }, configurable: true });
		return { request, state };
	};

	/** Another tab or window, which holds the folder lock until `release`: its copy of the feature is not this one. */
	const anotherTab = () => {
		const { request } = installLocks();
		let release: () => void;
		const holding = new Promise<void>((resolve) => (release = resolve));
		const held = request(`gramax-workspace-tools:${fixture.current.path()}`, { mode: "exclusive" }, () => holding);
		return {
			request,
			release: async () => {
				release();
				await held;
			},
		};
	};

	const hung = <T>(work: Promise<T>) =>
		Promise.race([
			work.then(() => false),
			new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 5000)),
		]);

	test("a reload that comes while an ensure reads the folder and the ensure's clone do not wait for each other", async () => {
		await readAgainWithoutTools();
		installLocks();
		const read = gate();
		const isOnDisk = runtime().isOnDisk;
		jest.spyOn(runtime(), "isOnDisk").mockImplementationOnce(async function (this: ToolsRuntime) {
			await read.wait();
			return await isOnDisk.call(this);
		});

		const ensured = serverEnsure();
		await read.reached;
		const reloaded = reload.do({ ctx });
		read.release();

		expect(await hung(Promise.all([ensured, reloaded]))).toBe(false);
		expect(await reloaded).toMatchObject({ kind: "done", state: { status: "ready", onDisk: true } });
		expect(await getState.do({ ctx })).toMatchObject({ status: "ready", onDisk: true });
	});

	test("a reload that comes during a clone of its own tab deletes the folder under the lock it asked for", async () => {
		await readAgainWithoutTools();
		const locks = installLocks();
		const held = gate();
		const clone = GitCommands.prototype.clone;
		jest.spyOn(GitCommands.prototype, "clone").mockImplementationOnce(async function (this: GitCommands, ...args) {
			await clone.apply(this, args);
			await held.wait();
		});
		const deletedUnderLock: boolean[] = [];
		const remove = Workspace.prototype.removeCatalogByPath;
		jest.spyOn(Workspace.prototype, "removeCatalogByPath").mockImplementation(async function (
			this: Workspace,
			...args
		) {
			deletedUnderLock.push(locks.state.held > 0);
			return await remove.apply(this, args);
		});

		const ensured = serverEnsure();
		await held.reached;
		const reloaded = reload.do({ ctx });
		held.release();

		expect(await hung(Promise.all([ensured, reloaded]))).toBe(false);
		expect(await reloaded).toMatchObject({ kind: "done", state: { status: "ready", onDisk: true } });
		expect(deletedUnderLock).toEqual([true]);
	});

	test("a clone waits for the one another tab runs in the folder, and takes up what it made", async () => {
		await readAgainWithoutTools();
		const tab = anotherTab();
		const cloned = jest.spyOn(Workspace.prototype, "cloneCatalog");
		let answered = false;

		const ensured = serverEnsure().finally(() => {
			answered = true;
		});
		await new Promise((resolve) => setTimeout(resolve, 100));
		expect(answered).toBe(false);
		expect(tab.request).toHaveBeenCalledTimes(2);

		git(fixture.workspace, `clone -q http://${MOCK_SERVER}/${SERVED}.git ${TOOLS_FOLDER}`);
		await tab.release();

		expect(await ensured).toMatchObject({ status: "ready", onDisk: true });
		expect(cloned).not.toHaveBeenCalled();
		expect(await shownFragment()).toContain("Requisites text");
	});

	test("a reload waits for what another tab runs in the folder, and clones under the same lock", async () => {
		const tab = anotherTab();
		const remove = jest.spyOn(Workspace.prototype, "removeCatalogByPath");

		const reloaded = reload.do({ ctx });
		await new Promise((resolve) => setTimeout(resolve, 100));
		expect(remove).not.toHaveBeenCalled();

		await tab.release();
		expect(await reloaded).toMatchObject({ kind: "done", state: { status: "ready", onDisk: true } });
		expect(remove).toHaveBeenCalledTimes(1);
		expect(
			tab.request.mock.calls.filter(([name]) => name === `gramax-workspace-tools:${fixture.current.path()}`),
		).toHaveLength(2);
	});

	test("a clone takes up no repository another tab cloned for another path, and says so", async () => {
		const stopOther = serveRepository("wt-other", TOOLS);
		try {
			await readAgainWithoutTools();
			const tab = anotherTab();
			const cloned = jest.spyOn(Workspace.prototype, "cloneCatalog");

			const ensured = serverEnsure();
			await new Promise((resolve) => setTimeout(resolve, 100));
			git(fixture.workspace, `clone -q http://${MOCK_SERVER}/${SERVED_GROUP}/wt-other.git ${TOOLS_FOLDER}`);
			await tab.release();

			expect(await ensured).toMatchObject({
				status: "error",
				error: { kind: "mismatch", message: t("workspace-tools.error-mismatch") },
			});
			expect(cloned).not.toHaveBeenCalled();
			expect(await runtime().reader.resolve("fragment", "req")).toBeNull();
		} finally {
			runtime().clearError();
			await fixture.current.removeCatalogByPath(new Path(TOOLS_FOLDER), true);
			stopOther();
		}
	});

	test("an ensure answers once a clone core runs in the folder is over, as one revived from the previous run", async () => {
		await readAgainWithoutTools();
		let finish: () => void;
		jest.spyOn(GitStorage, "clone").mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
		const revived = cloneSubject(fixture.current.path(), SERVED_NAME);
		const author = { userName: "autopull", userEmail: "autopull" };
		const source: GitSourceData = { sourceType: SourceType.gitLab, domain: MOCK_SERVER, token: "", ...author };
		const data = { source, group: SERVED_GROUP, name: SERVED_NAME };
		void fixture.app.rp.clone(fixture.current.getFileStructure(), new Path(TOOLS_FOLDER), revived, data);
		const cloned = jest.spyOn(Workspace.prototype, "cloneCatalog");
		let answered = false;

		const ensured = serverEnsure().finally(() => {
			answered = true;
		});
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(answered).toBe(false);
		expect(enabled(await getState.do({ ctx })).status).toBe("cloning");

		git(fixture.workspace, `clone -q http://${MOCK_SERVER}/${SERVED}.git ${TOOLS_FOLDER}`);
		finish();

		expect(await ensured).toMatchObject({ status: "ready", onDisk: true });
		expect(cloned).not.toHaveBeenCalled();
		expect(await shownFragment()).toContain("Requisites text");
	});
});
