import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import ensure from "@app/commands/workspaceTools/ensure";
import reload from "@app/commands/workspaceTools/reload";
import * as env from "@app/resolveModule/env";
import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import * as AutoPull from "@core/AutoPull/AutoPull";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import { healthcheckEvents } from "@ext/git/core/GitCommands/errors/HealthcheckEvents";
import GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import ScopedCatalogs from "@ext/git/core/ScopedCatalogs/ScopedCatalogs";
import t from "@ext/localization/locale/translate";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { Workspace } from "@ext/workspace/Workspace";
import ToolsRuntime, { SERVER_RETRY_MS } from "../logic/ToolsRuntime";
import { TOOLS_FOLDER } from "../model/constants";
import ToolsFixture, { enabled, git, md, SERVED_GROUP, SKELETON, serveRepository, TOOLS_NAME } from "./toolsFixture";

const MOCK_SERVER = "localhost:8174";
const GES = { enterpriseCloud: { url: `http://${MOCK_SERVER}` } };
const DOCS = { "docs/.doc-root.yaml": "title: Docs\n", "docs/a.md": md("A", "a") };
const SERVED_NAME = "wt-broken";
const SERVED = `${SERVED_GROUP}/${SERVED_NAME}`;

const source = (userName: string): GitSourceData => ({
	sourceType: SourceType.gitLab,
	domain: MOCK_SERVER,
	protocol: "http",
	token: "",
	userEmail: `${userName}@test.test`,
	userName,
});

let fixture: ToolsFixture;
let app: Application;
let stopServing: () => void;
const ctx = new TestContext();

const runtime = () => ToolsRuntime.find(fixture.current);
const marker = () => join(fixture.tools, ".git", "first-clone-marker");

const resolveReq = async () =>
	ArticleProvider.resolve(await fixture.current.getContextlessCatalog("docs"), "fragment", "req");

/** The tools are on disk when the workspace starts, cloned before it, so nothing the feature ran has cloned yet. */
const startWithTools = async (mode: "editor" | "portal" = "editor") => {
	fixture = new ToolsFixture({}, DOCS, "none");
	git(fixture.workspace, `clone -q http://${MOCK_SERVER}/${SERVED}.git ${TOOLS_FOLDER}`);
	writeFileSync(marker(), "only the first clone has it");
	app = await fixture.start(SERVED, GES, mode);
	for (const command of [ensure, reload]) Reflect.set(command, "_app", app);
	expect(await resolveReq()).not.toBeNull();
};

/** What core does to a repository whose git call fails its healthcheck, as a corrupted object store makes it. */
const breakRepository = async (name = SERVED_NAME) => {
	const error = new Error("the repository failed its healthcheck");
	const healthcheck = jest.spyOn(GitVersionControl.prototype, "healthcheck").mockRejectedValue(error);
	await healthcheckEvents.emit("healthcheck-failed", { repoPath: fixture.tools, error });
	healthcheck.mockRestore();
	expect(fixture.current.getAllCatalogs().get(name).repo).toBeInstanceOf(BrokenRepository);
};

describe("A workspace tools repository that core marked broken", () => {
	beforeAll(() => {
		stopServing = serveRepository(SERVED_NAME, { ...SKELETON, "fragments/req.md": md("Requisites", "text") });
	});

	afterEach(async () => {
		jest.restoreAllMocks();
		await fixture.dispose();
	});

	afterAll(() => stopServing());

	test("on the client says so, keeps the way into its catalog, and loads it again once the user agrees", async () => {
		await startWithTools();
		jest.spyOn(env, "getExecutingEnvironment").mockReturnValue("web");
		jest.spyOn(app.rp, "getSourceDatas").mockReturnValue([source("user")]);
		jest.spyOn(app.rp, "getSourceData").mockReturnValue(source("user") as never);
		await breakRepository();

		const state = enabled(await ensure.do({ ctx }));
		expect(state).toMatchObject({
			status: "error",
			onDisk: true,
			error: { kind: "read", message: t("workspace-tools.error-broken") },
		});
		const catalog = await fixture.current.getContextlessCatalog(SERVED_NAME);
		expect(state.links.catalog).toBe(await catalog.getPathname());
		expect(await resolveReq()).toBeNull();

		expect(await reload.do({ ctx })).toEqual({ kind: "confirm", unpublished: null });
		expect(existsSync(marker())).toBe(true);

		const reloaded = await reload.do({ ctx, confirmed: "unknown" });

		expect(reloaded).toMatchObject({ kind: "done", state: { status: "ready", onDisk: true } });
		expect("error" in enabled((reloaded as { state: typeof state }).state)).toBe(false);
		expect(existsSync(marker())).toBe(false);
		expect(await resolveReq()).not.toBeNull();
	});

	test("on the client keeps it when the user's GES source is no longer valid, and says why", async () => {
		await startWithTools();
		jest.spyOn(env, "getExecutingEnvironment").mockReturnValue("web");
		jest.spyOn(app.rp, "getSourceDatas").mockReturnValue([{ ...source("user"), isInvalid: true }]);
		await breakRepository();
		expect(enabled(await ensure.do({ ctx })).error.message).toBe(t("workspace-tools.error-broken"));
		const remove = jest.spyOn(Workspace.prototype, "removeCatalogByPath");

		const reloaded = await reload.do({ ctx, confirmed: "unknown" });

		expect(reloaded).toMatchObject({
			kind: "done",
			state: { onDisk: true, error: { message: t("workspace-tools.error-broken") } },
			refusal: { kind: "reload", message: t("storage-not-connected") },
		});
		expect(remove).not.toHaveBeenCalled();
		expect(existsSync(marker())).toBe(true);
		expect(enabled(await ensure.do({ ctx }))).not.toHaveProperty("refusal");
	});

	test("stays broken after a failed fetch of it and a refused reload, and its fragments say they failed", async () => {
		await startWithTools();
		jest.spyOn(env, "getExecutingEnvironment").mockReturnValue("web");
		jest.spyOn(app.rp, "getSourceDatas").mockReturnValue([source("user")]);
		await breakRepository();
		expect(enabled(await ensure.do({ ctx })).status).toBe("error");
		const notReady = () => fixture.current.getFileStructure().articleScopes.get("workspace").notReady();

		// What `storage/getAllSyncCount?fetch=true` does to every catalog with a storage while the network is down.
		git(fixture.tools, "remote set-url origin http://localhost:1/unreachable.git");
		const { repo } = fixture.current.getAllCatalogs().get(SERVED_NAME);
		await expect(repo.storage.fetch(source("user"), false, false)).rejects.toBeDefined();

		expect(enabled(await ensure.do({ ctx }))).toMatchObject({
			status: "error",
			error: { kind: "read", message: t("workspace-tools.error-broken") },
		});
		expect(await notReady()).toMatchObject({ state: "failed" });

		jest.spyOn(app.rp, "getSourceDatas").mockReturnValue([{ ...source("user"), isInvalid: true }]);
		expect(await reload.do({ ctx, confirmed: "unknown" })).toMatchObject({
			kind: "done",
			state: { status: "error", error: { kind: "read" } },
			refusal: { kind: "reload" },
		});
		expect(await notReady()).toMatchObject({ state: "failed" });
		expect(await resolveReq()).toBeNull();
	});

	test("says so in place of a failed read of what it published, and says it once", async () => {
		fixture = new ToolsFixture({ ...SKELETON, "fragments/req.md": md("Requisites", "text") }, DOCS);
		await fixture.start(undefined, {}, "editor");
		jest.spyOn(env, "getExecutingEnvironment").mockReturnValue("web");
		runtime().invalidatePublished(fixture.current.getAllCatalogs().get(TOOLS_NAME).repo);
		jest.spyOn(ScopedCatalogs.prototype, "getScopedCatalog").mockRejectedValueOnce(new Error("object not found"));
		expect(await resolveReq()).toBeNull();
		const unreadable = runtime().error;
		expect(unreadable).toMatchObject({ kind: "read", message: t("workspace-tools.error-unreadable") });
		await breakRepository(TOOLS_NAME);

		const broken = enabled(await runtime().state()).error;

		expect(broken).toMatchObject({ kind: "read", message: t("workspace-tools.error-broken") });
		expect(broken.seq).toBeGreaterThan(unreadable.seq);
		expect(enabled(await runtime().state()).error.seq).toBe(broken.seq);
	});

	test("on the server keeps the existing copy if neither server token is configured", async () => {
		await startWithTools("portal");
		jest.spyOn(AutoPull, "getWebhookSourceData").mockReturnValue(null);
		await breakRepository();

		expect(await resolveReq()).toBeNull();
		await runtime().reloadSettled();

		expect(existsSync(marker())).toBe(true);
	});

	test("on the server is loaded again by the first read that meets it, and not again right after", async () => {
		await startWithTools("portal");
		jest.spyOn(AutoPull, "getWebhookSourceData").mockReturnValue(source("autopull"));
		const remove = jest.spyOn(Workspace.prototype, "removeCatalogByPath");
		await breakRepository();

		expect(await resolveReq()).toBeNull();
		await runtime().reloadSettled();

		expect(remove).toHaveBeenCalledTimes(1);
		expect(existsSync(marker())).toBe(false);
		expect(await resolveReq()).not.toBeNull();
		const state = enabled(await runtime().state());
		expect(state).toMatchObject({ status: "ready", onDisk: true });
		expect("error" in state).toBe(false);

		await breakRepository();
		expect(await resolveReq()).toBeNull();
		await runtime().reloadSettled();
		expect(remove).toHaveBeenCalledTimes(1);
		expect(enabled(await runtime().state()).error).toMatchObject({
			kind: "read",
			message: t("workspace-tools.error-broken"),
		});

		const now = Date.now();
		jest.spyOn(Date, "now").mockReturnValue(now + SERVER_RETRY_MS + 1);
		expect(await resolveReq()).toBeNull();
		await runtime().reloadSettled();
		expect(remove).toHaveBeenCalledTimes(2);
		expect(await resolveReq()).not.toBeNull();
	});
});
