import ensure from "@app/commands/workspaceTools/ensure";
import getState from "@app/commands/workspaceTools/getState";
import * as env from "@app/resolveModule/env";
import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import t from "@ext/localization/locale/translate";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { Workspace } from "@ext/workspace/Workspace";
import * as ensureTools from "../logic/ensureTools";
import { RETRY_AFTER_FAILURE_MS } from "../logic/ToolsRuntime";
import ToolsFixture, { enabled, git, md, SERVED_GROUP, SKELETON, serveRepository } from "./toolsFixture";

const MOCK_SERVER = "localhost:8174";
const SERVED_NAME = "wt-failed";
const SERVED = `${SERVED_GROUP}/${SERVED_NAME}`;
const GES = { enterpriseCloud: { url: `http://${MOCK_SERVER}` } };
const DOCS = { "docs/.doc-root.yaml": "title: Docs\n", "docs/a.md": md("A", "a") };
const user: GitSourceData = {
	sourceType: SourceType.gitLab,
	domain: MOCK_SERVER,
	protocol: "http",
	token: "",
	userEmail: "user@test.test",
	userName: "user",
};

let fixture: ToolsFixture;
let app: Application;
let stopServing: () => void;
const ctx = new TestContext();

/** A user's page on the web: the clone runs with the user's GES source, and nothing clones on init. */
const startOnTheWeb = async (toolsRepository: string) => {
	fixture = new ToolsFixture({}, DOCS, "none");
	jest.spyOn(ensureTools, "ensureOnServer").mockResolvedValue(undefined);
	app = await fixture.start(toolsRepository, GES, "editor");
	jest.spyOn(env, "getExecutingEnvironment").mockReturnValue("web");
	jest.spyOn(app.rp, "getSourceDatas").mockReturnValue([user]);
	jest.spyOn(app.rp, "getSourceData").mockReturnValue(user as never);
	for (const command of [ensure, getState]) Reflect.set(command, "_app", app);
};

const later = (ms: number) => {
	const now = Date.now();
	jest.spyOn(Date, "now").mockReturnValue(now + ms);
};

describe("A clone of the workspace tools that failed", () => {
	beforeAll(() => {
		stopServing = serveRepository(SERVED_NAME, { ...SKELETON, "fragments/req.md": md("Requisites", "text") });
	});

	afterEach(async () => {
		jest.restoreAllMocks();
		await fixture.dispose();
	});

	afterAll(() => stopServing());

	test("stays in the state, and a repeated ensure does not clone again right away", async () => {
		await startOnTheWeb("gramax-test/workspace-tools-missing");
		const clone = jest.spyOn(Workspace.prototype, "cloneCatalog");

		const failed = enabled(await ensure.do({ ctx }));
		const again = enabled(await ensure.do({ ctx }));
		const state = enabled(await getState.do({ ctx }));

		expect(failed).toMatchObject({
			status: "error",
			onDisk: false,
			error: { kind: "clone", message: t("workspace-tools.error-no-access"), code: "no-access" },
		});
		expect(again.error).toEqual(failed.error);
		expect(state).toMatchObject({ status: "error", onDisk: false, error: failed.error });
		expect(clone).toHaveBeenCalledTimes(1);
	});

	test("stays in the state when the workspace is read again", async () => {
		await startOnTheWeb("gramax-test/workspace-tools-missing");
		const failed = enabled(await ensure.do({ ctx }));

		await app.wm.setWorkspace(fixture.current.path());

		expect(enabled(await getState.do({ ctx }))).toMatchObject({ status: "error", error: failed.error });
	});

	test("is tried again by a later ensure, as a new error if it fails again", async () => {
		await startOnTheWeb("gramax-test/workspace-tools-missing");
		const failed = enabled(await ensure.do({ ctx }));
		const clone = jest.spyOn(Workspace.prototype, "cloneCatalog");

		later(RETRY_AFTER_FAILURE_MS + 1);
		const retried = enabled(await ensure.do({ ctx }));

		expect(clone).toHaveBeenCalledTimes(1);
		expect(retried).toMatchObject({ status: "error", error: { kind: "clone" } });
		expect(retried.error.seq).toBeGreaterThan(failed.error.seq);
	});

	test("belongs to the path it cloned, not to the one the workspace changed to while it ran", async () => {
		await startOnTheWeb("gramax-test/workspace-tools-missing");
		let release: () => void;
		let reach: () => void;
		const released = new Promise<void>((resolve) => (release = resolve));
		const reached = new Promise<void>((resolve) => (reach = resolve));
		const clone = GitCommands.prototype.clone;
		jest.spyOn(GitCommands.prototype, "clone").mockImplementation(async function (this: GitCommands, ...args) {
			reach();
			await released;
			return clone.apply(this, args);
		});

		const failing = ensure.do({ ctx });
		await reached;
		fixture.current.yaml().set("toolsRepository", SERVED);
		await fixture.current.events.emit("config-updated", {});
		release();
		await failing;

		const state = enabled(await getState.do({ ctx }));
		expect(state).toMatchObject({ catalogName: SERVED_NAME, status: "absent" });
		expect("error" in state).toBe(false);
		expect(await ensure.do({ ctx })).toMatchObject({ status: "ready", onDisk: true });
	});

	test("is cleared once a repository of the path is on disk, whoever cloned it", async () => {
		await startOnTheWeb(SERVED);
		jest.spyOn(Workspace.prototype, "cloneCatalog").mockResolvedValueOnce({ ok: false, error: "offline" });
		expect(await ensure.do({ ctx })).toMatchObject({ status: "error", error: { kind: "clone" } });

		// Another window clones the tools, and the watcher tells this one.
		git(fixture.workspace, `clone -q http://${MOCK_SERVER}/${SERVED}.git .workspace/tools`);
		await fixture.notify([{ relPath: "", kind: { type: "rescan" } }]);

		const state = await getState.do({ ctx });
		expect(state).toMatchObject({ status: "ready", onDisk: true });
		expect("error" in state).toBe(false);
	});

	test("is cleared by a clone that lands", async () => {
		await startOnTheWeb("gramax-test/workspace-tools-missing");
		await ensure.do({ ctx });

		fixture.current.yaml().set("toolsRepository", SERVED);
		await fixture.current.events.emit("config-updated", {});
		const state = await ensure.do({ ctx });

		expect(state).toMatchObject({ status: "ready", onDisk: true });
		expect("error" in state).toBe(false);
	});
});
