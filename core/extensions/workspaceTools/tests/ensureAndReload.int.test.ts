import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fetchCatalog from "@app/commands/storage/fetch";
import getAllSyncCount from "@app/commands/storage/getAllSyncCount";
import ensure from "@app/commands/workspaceTools/ensure";
import reload from "@app/commands/workspaceTools/reload";
import TestContext from "@app/test/TestContext";
import * as AutoPull from "@core/AutoPull/AutoPull";
import { releasePull, tryAcquirePull } from "@core/AutoPull/PullDebounce";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import * as nativeGit from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type GitSourceType from "@ext/git/core/model/GitSourceType";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import { TEST_GIT_FIXTURES_PATH } from "@ext/git/test/testGitFixturesPath";
import t from "@ext/localization/locale/translate";
import * as otel from "@ext/loggers/opentelemetry";
import type IPermission from "@ext/security/logic/Permission/IPermission";
import Permission from "@ext/security/logic/Permission/Permission";
import {
	configureWorkspacePermission,
	editCatalogContentPermission,
	editWorkspaceToolsPermission,
	readPermission,
} from "@ext/security/logic/Permission/Permissions";
import StrictPermissionMap from "@ext/security/logic/PermissionMap/StrictPermissionMap";
import User from "@ext/security/logic/User/User";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { Workspace } from "@ext/workspace/Workspace";
import * as ensureTools from "../logic/ensureTools";
import ToolsRuntime, { RETRY_AFTER_FAILURE_MS } from "../logic/ToolsRuntime";
import type { ToolsError, WorkspaceToolsState } from "../model/types";
import ToolsFixture, { enabled, git, md, SERVED_GROUP, SKELETON, serveRepository, writeFiles } from "./toolsFixture";

const MOCK_SERVER = "localhost:8174";
const GES = { enterpriseCloud: { url: `http://${MOCK_SERVER}` } };
const DOCS = { "docs/.doc-root.yaml": "title: Docs\n", "docs/a.md": md("A", "a") };
const SERVED_NAME = "wt-reload";
const SERVED = `${SERVED_GROUP}/${SERVED_NAME}`;
const MISSING = `${SERVED_GROUP}/does-not-exist`;
let stopServing: () => void;

beforeAll(() => {
	stopServing = serveRepository(SERVED_NAME, SKELETON);
});

afterAll(() => stopServing());

const source = (sourceType: GitSourceType, userName: string): GitSourceData => ({
	sourceType,
	domain: MOCK_SERVER,
	protocol: "http",
	token: "",
	userEmail: `${userName}@test.test`,
	userName,
});

let fixture: ToolsFixture;
const ctx = new TestContext();

const runtime = () => ToolsRuntime.find(fixture.current);

/** What the server does by itself, at init, on a new path, or on a read that finds nothing: clones what is missing. */
const serverEnsure = async () => {
	await ensureTools.ensureOnServer(runtime());
	return await runtime().state();
};

/** The workspace is ready and the tools are not on disk yet: the clone on init is kept from running. */
const startWithoutClone = async (toolsRepository = SERVED, mode: "editor" | "portal" = "editor") => {
	fixture = new ToolsFixture({}, DOCS, "none");
	const onInit = jest.spyOn(ensureTools, "ensureOnServer").mockResolvedValue(undefined);
	const app = await fixture.start(toolsRepository, GES, mode);
	expect(onInit).toHaveBeenCalled();
	onInit.mockRestore();
	for (const command of [ensure, reload]) Reflect.set(command, "_app", app);
	return app;
};

// Each test clones real repositories through the fixture; next to other int suites the first one alone outlasts 15 s.
jest.setTimeout(45_000);

describe("Loading the workspace tools on request", () => {
	afterEach(async () => {
		jest.restoreAllMocks();
		await fixture.dispose();
	});

	test("clones nothing on the server for a request, and only reports", async () => {
		await startWithoutClone();
		jest.spyOn(AutoPull, "getWebhookSourceData").mockReturnValue(source(SourceType.gitLab, "autopull"));
		const clone = jest.spyOn(Workspace.prototype, "cloneCatalog");

		const states = await Promise.all([ensure.do({ ctx }), ensure.do({ ctx })]);

		expect(states).toEqual([
			expect.objectContaining({ status: "absent" }),
			expect.objectContaining({ status: "absent" }),
		]);
		expect(clone).not.toHaveBeenCalled();
		expect(existsSync(join(fixture.tools, ".git"))).toBe(false);
	});

	test("on the server clones them by itself with its credentials", async () => {
		await startWithoutClone();
		jest.spyOn(AutoPull, "getWebhookSourceData").mockReturnValue(source(SourceType.gitLab, "autopull"));
		expect(await runtime().state()).toMatchObject({ status: "absent", onDisk: false });

		const state = await serverEnsure();

		expect(state).toMatchObject({ enabled: true, catalogName: SERVED_NAME, status: "ready", onDisk: true });
		expect(existsSync(join(fixture.tools, ".git"))).toBe(true);
	});

	test("clones once for calls that come together", async () => {
		await startWithoutClone();
		jest.spyOn(AutoPull, "getWebhookSourceData").mockReturnValue(source(SourceType.gitLab, "autopull"));
		const clone = jest.spyOn(Workspace.prototype, "cloneCatalog");

		const states = await Promise.all([serverEnsure(), serverEnsure(), serverEnsure()]);

		expect(states.map((state) => state.enabled && state.status)).toEqual(["ready", "ready", "ready"]);
		expect(clone).toHaveBeenCalledTimes(1);
	});

	test("reports every failed attempt as a new error", async () => {
		await startWithoutClone(MISSING);
		jest.spyOn(AutoPull, "getWebhookSourceData").mockReturnValue(source(SourceType.gitLab, "autopull"));

		const first = await serverEnsure();
		jest.spyOn(Date, "now").mockReturnValue(Date.now() + RETRY_AFTER_FAILURE_MS + 1);
		const second = await serverEnsure();

		expect(first).toMatchObject({ status: "error", onDisk: false, error: { kind: "clone" } });
		expect(second).toMatchObject({ status: "error", error: { kind: "clone" } });
		expect(enabled(second).error.seq).toBeGreaterThan(enabled(first).error.seq);
	});

	test("clones with the user's GES credentials on the client", async () => {
		const app = await startWithoutClone();
		const user = source(SourceType.gitHub, "user");
		jest.spyOn(app.rp, "getSourceDatas").mockReturnValue([user]);
		const credentials = jest.spyOn(app.rp, "getSourceData").mockReturnValue(user as never);

		await ensureTools.ensureForUser(runtime(), app.rp, ctx);

		expect(credentials).toHaveBeenCalledWith(ctx, MOCK_SERVER);
		expect(await runtime().state()).toMatchObject({ status: "ready", onDisk: true });
	});

	test("clones nothing on the client until the workspace has its GES source", async () => {
		const app = await startWithoutClone();
		jest.spyOn(app.rp, "getSourceDatas").mockReturnValue([]);
		const clone = jest.spyOn(Workspace.prototype, "cloneCatalog");

		await ensureTools.ensureForUser(runtime(), app.rp, ctx);

		expect(clone).not.toHaveBeenCalled();
		expect(await runtime().state()).toMatchObject({ status: "absent", onDisk: false, noSource: true });
	});

	test("clones nothing, and reports no error, once the user's GES source is no longer valid", async () => {
		const app = await startWithoutClone();
		jest.spyOn(app.rp, "getSourceDatas").mockReturnValue([
			{ ...source(SourceType.gitHub, "user"), isInvalid: true },
		]);
		const clone = jest.spyOn(Workspace.prototype, "cloneCatalog");

		await ensureTools.ensureForUser(runtime(), app.rp, ctx);

		expect(clone).not.toHaveBeenCalled();
		expect(await runtime().state()).toEqual(expect.objectContaining({ status: "absent", onDisk: false }));
		expect("error" in (await runtime().state())).toBe(false);
	});

	test("says a fragment will not come once an ensure found no GES source to clone with", async () => {
		const app = await startWithoutClone();
		const user = source(SourceType.gitHub, "user");
		const notReady = () => fixture.current.getFileStructure().articleScopes.get("workspace").notReady();
		expect(await notReady()).toMatchObject({ state: "loading" });

		jest.spyOn(app.rp, "getSourceDatas").mockReturnValue([{ ...user, isInvalid: true }]);
		await ensureTools.ensureForUser(runtime(), app.rp, ctx);
		expect(await notReady()).toMatchObject({ state: "failed" });

		jest.spyOn(app.rp, "getSourceDatas").mockReturnValue([user]);
		jest.spyOn(app.rp, "getSourceData").mockReturnValue(user as never);
		await ensureTools.ensureForUser(runtime(), app.rp, ctx);
		expect(await notReady()).toBeNull();
	});

	test("reports no error when the user signs out while the clone runs", async () => {
		const app = await startWithoutClone(MISSING);
		const user = source(SourceType.gitHub, "user");
		jest.spyOn(app.rp, "getSourceDatas").mockReturnValue([user]);
		jest.spyOn(app.rp, "getSourceData")
			.mockReturnValueOnce(user as never)
			.mockReturnValue({ ...user, isInvalid: true } as never);

		await ensureTools.ensureForUser(runtime(), app.rp, ctx);

		const state = await runtime().state();
		expect(state).toMatchObject({ status: "absent", onDisk: false });
		expect("error" in state).toBe(false);
	});

	test("loads them again, dropping the unpublished changes", async () => {
		await startWithoutClone();
		jest.spyOn(AutoPull, "getWebhookSourceData").mockReturnValue(source(SourceType.gitLab, "autopull"));
		await serverEnsure();
		writeFileSync(join(fixture.tools, "unpublished.md"), md("Unpublished", "text"));
		runtime().entry().repo.resetCachedStatus();
		expect(await runtime().state()).toMatchObject({ status: "ready", unpublished: 1 });

		const clone = jest.spyOn(Workspace.prototype, "cloneCatalog");

		const [state, again] = await Promise.all([
			reload.do({ ctx, confirmed: "1" }),
			reload.do({ ctx, confirmed: "1" }),
		]);

		expect(state).toMatchObject({ kind: "done", state: { status: "ready", onDisk: true, unpublished: 0 } });
		expect(again).toMatchObject({ kind: "done", state: { status: "ready", onDisk: true } });
		expect(clone).toHaveBeenCalledTimes(1);
		expect(existsSync(join(fixture.tools, "unpublished.md"))).toBe(false);
	});
});

describe("Loading the workspace tools again in a read-only app, as on a portal", () => {
	let app: Awaited<ReturnType<typeof startWithoutClone>>;
	const marker = () => join(fixture.tools, ".git", "e2e-reload-marker");

	beforeEach(async () => {
		app = await startWithoutClone(SERVED, "portal");
		jest.spyOn(AutoPull, "getWebhookSourceData").mockReturnValue(source(SourceType.gitLab, "autopull"));
		await serverEnsure();
		writeFileSync(marker(), "only the first clone has it");
	});

	afterEach(async () => {
		jest.restoreAllMocks();
		await fixture.dispose();
	});

	const signedIn = (workspacePermission: IPermission, toolsPermission: IPermission = readPermission) =>
		new TestContext({
			user: new User(
				true,
				{ name: "Portal user", id: "portal-user", mail: "portal-user@test.test" },
				undefined,
				new StrictPermissionMap({ [app.wm.current().path()]: workspacePermission }),
				new StrictPermissionMap({ [SERVED_NAME]: toolsPermission }),
			),
		});

	test("refuses someone who can only read the tools, and leaves the folder as it is", async () => {
		await expect(reload.do({ ctx: signedIn(new Permission([])) })).rejects.toThrow("workspace administrator");
		expect(existsSync(marker())).toBe(true);
	});

	test("refuses someone who can edit the tools catalog but cannot configure the workspace", async () => {
		await expect(reload.do({ ctx: signedIn(new Permission([]), editCatalogContentPermission) })).rejects.toThrow(
			"workspace administrator",
		);
		expect(existsSync(marker())).toBe(true);
	});

	test("refuses someone who can edit the workspace tools without workspace administrator rights", async () => {
		await expect(reload.do({ ctx: signedIn(editWorkspaceToolsPermission) })).rejects.toThrow(
			"workspace administrator",
		);
		expect(existsSync(marker())).toBe(true);
	});

	test("refuses reload and keeps the folder when neither server token is configured", async () => {
		jest.spyOn(AutoPull, "getWebhookSourceData").mockReturnValue(null);
		const remove = jest.spyOn(Workspace.prototype, "removeCatalogByPath");

		expect(await reload.do({ ctx: signedIn(configureWorkspacePermission) })).toMatchObject({
			kind: "done",
			state: { status: "ready", onDisk: true },
			refusal: {
				kind: "reload",
				code: "no-access",
				message: t("workspace-tools.error-no-server-token"),
			},
		});
		expect(remove).not.toHaveBeenCalled();
		expect(existsSync(marker())).toBe(true);
	});

	test("clones again for a workspace administrator, without asking about what the folder holds", async () => {
		writeFiles(fixture.tools, { "fragments/stray.md": md("Stray", "text") });

		expect(await reload.do({ ctx: signedIn(configureWorkspacePermission) })).toMatchObject({
			kind: "done",
			state: { status: "ready", onDisk: true },
		});
		expect(existsSync(marker())).toBe(false);
		expect(existsSync(join(fixture.tools, "fragments", "stray.md"))).toBe(false);
	});
});

describe("Loading the workspace tools again asks first", () => {
	beforeEach(async () => {
		await startWithoutClone();
		jest.spyOn(AutoPull, "getWebhookSourceData").mockReturnValue(source(SourceType.gitLab, "autopull"));
		await serverEnsure();
	});

	afterEach(async () => {
		jest.restoreAllMocks();
		await fixture.dispose();
	});

	const unpublishedFile = join("fragments", "unpublished.md");
	const writeUnpublished = () => writeFiles(fixture.tools, { [unpublishedFile]: md("Unpublished", "text") });

	test("deletes nothing until the user confirms the very count of unpublished files", async () => {
		writeUnpublished();

		expect(await reload.do({ ctx })).toEqual({ kind: "confirm", unpublished: 1 });
		expect(await reload.do({ ctx, confirmed: "2" })).toEqual({ kind: "confirm", unpublished: 1 });
		expect(await reload.do({ ctx, confirmed: "unknown" })).toEqual({ kind: "confirm", unpublished: 1 });
		expect(existsSync(join(fixture.tools, unpublishedFile))).toBe(true);

		expect(await reload.do({ ctx, confirmed: "1" })).toMatchObject({ kind: "done", state: { status: "ready" } });
		expect(existsSync(join(fixture.tools, unpublishedFile))).toBe(false);
	});

	test("counts the files of commits that were never published", async () => {
		writeUnpublished();
		git(fixture.tools, "add -A");
		git(fixture.tools, 'commit -q -m "published nowhere"');
		expect(git(fixture.tools, "status --porcelain")).toBe("");

		expect(await reload.do({ ctx })).toEqual({ kind: "confirm", unpublished: 1 });
		expect(git(fixture.tools, "log -1 --format=%s")).toBe("published nowhere");
	});

	test("counts a stash, which may be the only copy of work an interrupted sync put aside", async () => {
		writeFiles(fixture.tools, { "fragments/_index.md": md("Fragments", "put aside", "order: 1\n") });
		git(fixture.tools, 'stash push -q -m "sync"');
		expect(git(fixture.tools, "status --porcelain")).toBe("");

		expect(await reload.do({ ctx })).toEqual({ kind: "confirm", unpublished: 1 });
		expect(git(fixture.tools, "stash list")).toContain("sync");
	});

	test("counts the commits of a detached head, which no branch keeps", async () => {
		git(fixture.tools, "checkout -q --detach");
		writeUnpublished();
		git(fixture.tools, "add -A");
		git(fixture.tools, 'commit -q -m "on no branch"');

		expect(await reload.do({ ctx })).toEqual({ kind: "confirm", unpublished: 1 });
	});

	test("asks about changes it cannot count instead of taking them for none", async () => {
		jest.spyOn(runtime().entry().repo, "status").mockRejectedValue(new Error("the index is unreadable"));

		expect(await reload.do({ ctx })).toEqual({ kind: "confirm", unpublished: null });
		expect(await reload.do({ ctx, confirmed: "0" })).toEqual({ kind: "confirm", unpublished: null });
		expect(existsSync(join(fixture.tools, ".git"))).toBe(true);

		expect(await reload.do({ ctx, confirmed: "unknown" })).toMatchObject({
			kind: "done",
			state: { status: "ready" },
		});
	});

	test("counts a change saved while it asks the repository, and deletes nothing it has not counted", async () => {
		const fetch = GitStorage.prototype.fetch;
		jest.spyOn(GitStorage.prototype, "fetch").mockImplementationOnce(async function (this: GitStorage, ...args) {
			// Another tab or window saves a tool while the network answers.
			writeUnpublished();
			return await fetch.apply(this, args);
		});

		expect(await reload.do({ ctx })).toEqual({ kind: "confirm", unpublished: 1 });
		expect(existsSync(join(fixture.tools, unpublishedFile))).toBe(true);
	});

	test("asks about the changes before it goes to the network, and fetches once for a confirmed reload", async () => {
		writeUnpublished();
		const fetch = jest.spyOn(GitStorage.prototype, "fetch");

		expect(await reload.do({ ctx })).toEqual({ kind: "confirm", unpublished: 1 });
		expect(fetch).not.toHaveBeenCalled();

		expect(await reload.do({ ctx, confirmed: "1" })).toMatchObject({ kind: "done", state: { status: "ready" } });
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	test("reads what its fetch published even when it deletes nothing after it", async () => {
		const upstream = mkdtempSync(join(tmpdir(), "gx-upstream-"));
		git(upstream, `clone -q ${join(TEST_GIT_FIXTURES_PATH, `${SERVED_NAME}.git`)} .`);
		writeFiles(upstream, { "fragments/fetched.md": md("Fetched", "published meanwhile") });
		git(upstream, "add -A");
		git(upstream, 'commit -q -m "fetched"');
		git(upstream, "push -q origin HEAD:master");
		rmSync(upstream, { recursive: true, force: true });
		expect(await runtime().reader.resolve("fragment", "fetched")).toBeNull();
		const fetch = GitStorage.prototype.fetch;
		jest.spyOn(GitStorage.prototype, "fetch").mockImplementationOnce(async function (this: GitStorage, ...args) {
			writeUnpublished();
			return await fetch.apply(this, args);
		});

		expect(await reload.do({ ctx })).toEqual({ kind: "confirm", unpublished: 1 });
		expect(await runtime().reader.resolve("fragment", "fetched")).not.toBeNull();
	});

	test("keeps the folder, its changes with it, when the repository cannot be reached", async () => {
		writeUnpublished();
		const offline = { ...source(SourceType.gitLab, "autopull"), domain: "localhost:1" };
		jest.spyOn(AutoPull, "getWebhookSourceData").mockReturnValue(offline);
		git(fixture.tools, "remote set-url origin http://localhost:1/remoteRep.git");
		await RepositoryProvider.resetRepo();
		const remove = jest.spyOn(Workspace.prototype, "removeCatalogByPath");

		expect(await reload.do({ ctx })).toEqual({ kind: "confirm", unpublished: 1 });
		const first = await reload.do({ ctx, confirmed: "1" });
		expect(first).toMatchObject({ kind: "done", refusal: { kind: "reload" } });
		const result = await reload.do({ ctx, confirmed: "1" });

		// A refusal is the answer to the user's own request, told each time: never taken for a background update.
		expect(result).toMatchObject({
			kind: "done",
			state: { status: "ready", onDisk: true },
			refusal: { kind: "reload" },
		});
		const refusalOf = (answer: typeof result) => (answer as { refusal: ToolsError }).refusal;
		expect(refusalOf(result).seq).toBeGreaterThan(refusalOf(first).seq);
		// Told to whoever asked and kept nowhere: no later state carries it to someone else.
		expect((result as { state: WorkspaceToolsState }).state).not.toHaveProperty("refusal");
		expect(await runtime().state()).not.toHaveProperty("refusal");
		expect(remove).not.toHaveBeenCalled();
		expect(existsSync(join(fixture.tools, unpublishedFile))).toBe(true);
		const { message } = refusalOf(result);
		expect(message).toMatch(/\S/);
		expect(message).not.toMatch(/Args|autopull|cancelToken/);
	});

	test("waits for a portal's pull of the tools under way, and lets no pull start while it runs", async () => {
		expect(tryAcquirePull(SERVED_NAME)).toBe(true);
		const remove = jest.spyOn(Workspace.prototype, "removeCatalogByPath");
		let pullRefused = false;
		const cloneCatalog = Workspace.prototype.cloneCatalog;
		jest.spyOn(Workspace.prototype, "cloneCatalog").mockImplementationOnce(async function (this: Workspace, args) {
			pullRefused = !tryAcquirePull(SERVED_NAME);
			return await cloneCatalog.call(this, args);
		});

		const reloaded = reload.do({ ctx });
		await new Promise((resolve) => setTimeout(resolve, 300));
		expect(remove).not.toHaveBeenCalled();

		releasePull(SERVED_NAME);
		expect(await reloaded).toMatchObject({ kind: "done", state: { status: "ready", onDisk: true } });
		expect(remove).toHaveBeenCalledTimes(1);
		expect(pullRefused).toBe(true);
		expect(tryAcquirePull(SERVED_NAME)).toBe(true);
		releasePull(SERVED_NAME);
	});

	test("keeps the folder when the repository refuses the user, and says a reload cannot help", async () => {
		writeUnpublished();
		git(fixture.tools, `remote set-url origin http://${MOCK_SERVER}/${SERVED_GROUP}/no-such-tools.git`);
		await RepositoryProvider.resetRepo();
		const remove = jest.spyOn(Workspace.prototype, "removeCatalogByPath");

		const result = await reload.do({ ctx, confirmed: "1" });

		expect(result).toMatchObject({
			kind: "done",
			state: { onDisk: true },
			refusal: { kind: "reload", message: t("workspace-tools.error-server-no-access"), code: "no-access" },
		});
		expect(remove).not.toHaveBeenCalled();
		expect(existsSync(join(fixture.tools, unpublishedFile))).toBe(true);
	});

	/** A fetch of the tools that libgit2 fails with this error, the call arguments included. */
	const fetchFails = (name: string, reason: string, klass: number | undefined, code: number, subset = 1) =>
		jest.spyOn(nativeGit, "fetch").mockRejectedValue(
			new LibGit2Error(name, reason, subset, klass, code, "fetch", {
				repoPath: fixture.tools,
				creds: { authorName: "autopull", authorEmail: "autopull@test.test", accessToken: "secret-token" },
			}),
		);

	test("keeps the folder when the server's certificate is refused", async () => {
		writeUnpublished();
		fetchFails("git (fetch, 1, 16, 17)", "the SSL certificate is invalid", 16, 17);
		const remove = jest.spyOn(Workspace.prototype, "removeCatalogByPath");

		const result = await reload.do({ ctx, confirmed: "1" });

		expect(result).toMatchObject({ kind: "done", state: { onDisk: true }, refusal: { kind: "reload" } });
		expect(remove).not.toHaveBeenCalled();
		expect(existsSync(join(fixture.tools, unpublishedFile))).toBe(true);
	});

	test("keeps the folder for a failure on the way to the server that core has no name for", async () => {
		writeUnpublished();
		fetchFails("git (fetch, 1, 23, 1)", "failed to start SSH session: Unable to exchange encryption keys", 23, 1);
		const remove = jest.spyOn(Workspace.prototype, "removeCatalogByPath");
		const events = jest.spyOn(otel, "addEvent");

		const result = await reload.do({ ctx, confirmed: "1" });

		expect(result).toMatchObject({
			kind: "done",
			state: { onDisk: true },
			refusal: {
				kind: "reload",
				message: t("workspace-tools.error-unexpected"),
				details: expect.stringContaining("SSH session"),
			},
		});
		expect(remove).not.toHaveBeenCalled();
		const [, , attributes] = events.mock.calls.find(([name]) => name === "workspace-tools-probe-failed");
		expect(attributes).toMatchObject({ class: 23, local: false });
		expect(JSON.stringify(attributes)).not.toMatch(/Args|autopull@test\.test|secret-token|repoPath/);
	});

	test("keeps the folder when the browser's request never reaches the server", async () => {
		writeUnpublished();
		// What the web build's transport throws when the request is refused, as seen on the stand.
		fetchFails(
			"git (fetch, 5, <unknown class>, 999)",
			"Failed to send request to 'https://ges.test/tools.git/info/refs?service=git-upload-pack': domain 'ges.test' unreachable or CORS headers incorrect",
			undefined,
			999,
			5,
		);
		const remove = jest.spyOn(Workspace.prototype, "removeCatalogByPath");

		const result = await reload.do({ ctx, confirmed: "1" });

		expect(result).toMatchObject({ kind: "done", state: { onDisk: true }, refusal: { code: "network" } });
		expect(remove).not.toHaveBeenCalled();
		expect(existsSync(join(fixture.tools, unpublishedFile))).toBe(true);
	});

	test("keeps the folder for a failure it cannot place, since the delete cannot be undone", async () => {
		writeUnpublished();
		fetchFails("git (fetch, 1, 35, -1)", "unexpected internal state", 35, -1);
		const remove = jest.spyOn(Workspace.prototype, "removeCatalogByPath");

		const result = await reload.do({ ctx, confirmed: "1" });

		expect(result).toMatchObject({
			kind: "done",
			state: { onDisk: true },
			refusal: {
				kind: "reload",
				message: t("workspace-tools.error-unexpected"),
				details: expect.stringContaining("unexpected internal state"),
			},
		});
		expect(remove).not.toHaveBeenCalled();
		expect(existsSync(join(fixture.tools, unpublishedFile))).toBe(true);
	});

	test("loads them again when the fetch fails in the local repository, as for a lock left in .git", async () => {
		const upstream = mkdtempSync(join(tmpdir(), "gx-upstream-"));
		git(upstream, `clone -q ${join(TEST_GIT_FIXTURES_PATH, `${SERVED_NAME}.git`)} .`);
		writeFiles(upstream, { "fragments/later.md": md("Later", "published later") });
		git(upstream, "add -A");
		git(upstream, 'commit -q -m "later"');
		git(upstream, "push -q origin HEAD:master");
		rmSync(upstream, { recursive: true, force: true });
		const lock = join(fixture.tools, ".git/refs/remotes/origin/master.lock");
		writeFileSync(lock, "");
		const remove = jest.spyOn(Workspace.prototype, "removeCatalogByPath");
		const events = jest.spyOn(otel, "addEvent");

		const result = await reload.do({ ctx });

		const [, , attributes] = events.mock.calls.find(([name]) => name === "workspace-tools-probe-failed");
		expect(attributes).toMatchObject({ local: true });

		expect(result).toMatchObject({ kind: "done", state: { status: "ready", onDisk: true } });
		expect("error" in (result as { state: WorkspaceToolsState }).state).toBe(false);
		expect(remove).toHaveBeenCalledTimes(1);
		expect(existsSync(lock)).toBe(false);
		expect(existsSync(join(fixture.tools, "fragments/later.md"))).toBe(true);
	});

	test.each([
		[
			"the sync count of every catalog",
			() => getAllSyncCount.do({ ctx, shouldFetch: true, resetSyncCount: false }),
		],
		["a fetch of the open catalog", () => fetchCatalog.do({ ctx, catalogName: SERVED_NAME })],
	])("waits for %s fetching the tools before it deletes them", async (_, fetchInBackground) => {
		const app = fixture.app;
		for (const command of [getAllSyncCount, fetchCatalog]) Reflect.set(command, "_app", app);
		jest.spyOn(app.rp, "getSourceData").mockReturnValue(source(SourceType.gitLab, "user") as never);
		let started: () => void;
		const fetching = new Promise<void>((resolve) => (started = resolve));
		let release: () => void;
		const released = new Promise<void>((resolve) => (release = resolve));
		const storageFetch = GitStorage.prototype.fetch;
		// The fetch of the app's background, still waiting for the network when the reload is asked for.
		jest.spyOn(GitStorage.prototype, "fetch").mockImplementationOnce(async function (this: GitStorage, ...args) {
			started();
			await released;
			return await storageFetch.apply(this, args);
		});
		const remove = jest.spyOn(Workspace.prototype, "removeCatalogByPath");

		const background = fetchInBackground();
		await fetching;
		const reloaded = reload.do({ ctx });
		await new Promise((resolve) => setTimeout(resolve, 300));
		expect(remove).not.toHaveBeenCalled();

		release();
		await background;
		expect(await reloaded).toMatchObject({ kind: "done", state: { status: "ready", onDisk: true } });
		expect(remove).toHaveBeenCalledTimes(1);
	});

	test("reloads at once when nothing is unpublished", async () => {
		const clone = jest.spyOn(Workspace.prototype, "cloneCatalog");

		expect(await reload.do({ ctx })).toMatchObject({ kind: "done", state: { status: "ready", onDisk: true } });
		expect(clone).toHaveBeenCalledTimes(1);
	});
});
