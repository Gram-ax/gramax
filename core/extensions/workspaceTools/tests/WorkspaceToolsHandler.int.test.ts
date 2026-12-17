import { existsSync } from "node:fs";
import { join } from "node:path";
import reload from "@app/commands/workspaceTools/reload";
import * as env from "@app/resolveModule/env";
import TestContext from "@app/test/TestContext";
import * as AutoPull from "@core/AutoPull/AutoPull";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import UiLanguage from "@ext/localization/core/model/Language";
import t from "@ext/localization/locale/translate";
import getFragmentErrorMessage from "@ext/markdown/elements/fragment/render/logic/getFragmentErrorMessage";
import { cachedSettingsStore, getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import cloneSubject from "@ext/storage/logic/cloneSubject";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { Workspace } from "@ext/workspace/Workspace";
import type { ToolsError } from "@ext/workspaceTools";
import { waitFor } from "@testing-library/react";
import * as ensureTools from "../logic/ensureTools";
import { inEveryLanguage } from "../logic/inEveryLanguage";
import ToolsRuntime from "../logic/ToolsRuntime";
import { toolsBehavior } from "../logic/toolsBehavior";
import { TOOLS_FOLDER } from "../model/constants";
import ToolsFixture, {
	enabled,
	md,
	SERVED_GROUP,
	SKELETON,
	serveRepository,
	TOOLS_NAME,
	TOOLS_REPOSITORY,
	writeFiles,
} from "./toolsFixture";

const PUBLISHED = { ...SKELETON, "fragments/req.md": md("Requisites", "Requisites text") };

const DOCS = {
	"docs/.doc-root.yaml": "title: Docs\nsyntax: xml\n",
	"docs/a.md": md("A", '<fragment id="nope"/>\n\n<fragment id="qqqq" type="workspace" branch="master"/>'),
};

let fixture: ToolsFixture;

const runtime = () => ToolsRuntime.find(fixture.current);
const toolsEntry = (name = TOOLS_NAME) => fixture.current.getAllCatalogs().get(name);
const resolveReq = async () =>
	ArticleProvider.resolve(await fixture.current.getContextlessCatalog("docs"), "fragment", "req");

const configUpdated = async (toolsRepository: string | undefined) => {
	fixture.current.yaml().set("toolsRepository", toolsRepository);
	await fixture.current.events.emit("config-updated", {});
};

describe("Registering the workspace tools", () => {
	afterEach(async () => {
		jest.restoreAllMocks();
		await fixture.dispose();
	});

	test("registers the tools catalog at every init, under its repository's name, and reserves the name", async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		await fixture.start();

		for (let init = 0; init < 2; init++) {
			const entry = toolsEntry();
			expect(entry.basePath.value).toBe(TOOLS_FOLDER);
			expect(entry.behavior).toBe(toolsBehavior);
			expect(entry.props.title).toBe(t("workspace-tools.catalog-title"));
			expect(fixture.current.catalogNameError(TOOLS_NAME, new Path(TOOLS_NAME))).toBe(
				t("workspace-tools.reserved-name"),
			);
			expect((await resolveReq()).article.ref.path.value).toContain("fragments/req.md");
			await fixture.app.wm.setWorkspace(fixture.current.path());
		}
	});

	test("names the catalog and the error of its reserved name in the language current at each read", async () => {
		const previous = getCachedSetting("general.language");
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		await fixture.start();

		try {
			for (const language of [UiLanguage.ru, UiLanguage.en]) {
				cachedSettingsStore.getState().set("general.language", language);
				expect(toolsEntry().props.title).toBe(inEveryLanguage("workspace-tools.catalog-title")[language]);
				expect(fixture.current.userCatalogNameError(TOOLS_NAME)).toBe(
					inEveryLanguage("workspace-tools.reserved-name")[language],
				);
			}
		} finally {
			cachedSettingsStore.getState().set("general.language", previous);
		}
	});

	test("registers the tools of a workspace added with the path in its first config", async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		await fixture.start(null);
		const onInit = jest.spyOn(ensureTools, "ensureOnServer").mockResolvedValue(undefined);

		const added = await fixture.app.wm.addWorkspace(
			join(fixture.root, "added"),
			{ name: "Added", icon: "layers", toolsRepository: TOOLS_REPOSITORY },
			true,
		);
		await fixture.app.wm.setWorkspace(added);

		expect(fixture.current.yaml().get("toolsRepository")).toBe(TOOLS_REPOSITORY);
		expect(await runtime().state()).toMatchObject({ enabled: true, catalogName: TOOLS_NAME, onDisk: false });
		expect(onInit).toHaveBeenCalled();
		jest.restoreAllMocks();
	});

	test("takes the name from a catalog of the user, whose files stay", async () => {
		fixture = new ToolsFixture(PUBLISHED, {
			...DOCS,
			[`${TOOLS_NAME}/.doc-root.yaml`]: "title: Mine\n",
			[`${TOOLS_NAME}/mine.md`]: md("Mine", "mine"),
		});
		await fixture.start();

		expect(toolsEntry().basePath.value).toBe(TOOLS_FOLDER);
		expect(existsSync(join(fixture.workspace, TOOLS_NAME, "mine.md"))).toBe(true);
	});

	test("outside GES names the workspace tools in the error of a fragment found nowhere", async () => {
		cachedSettingsStore.getState().set("general.language", UiLanguage.ru);
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		await fixture.start(null);
		const docs = await fixture.current.getContextlessCatalog("docs");
		const article = docs.findItemByItemPath<Article>(new Path("docs/a.md"));
		const { parser, parserContextFactory } = fixture.app;

		await parseContent(article, docs, new TestContext(), parser, parserContextFactory);
		const errors = await article.parsedContent.read((parsed) =>
			parsed.tree.content.map((node) => getFragmentErrorMessage(node.attrs.error)),
		);

		expect(toolsEntry()).toBeUndefined();
		expect(await runtime().state()).toEqual({ enabled: false });
		expect(errors).toEqual([
			"Фрагмент nope не найден ни в каталоге, ни в общих материалах. Путь в каталоге: .gramax/fragments/nope.md",
			"Фрагмент qqqq не найден ни в каталоге, ни в общих материалах",
		]);
	});

	test("registers the catalog when the path comes with a config update", async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		await fixture.start(null);
		expect(await resolveReq()).toBeNull();

		await configUpdated(TOOLS_REPOSITORY);

		expect(toolsEntry().basePath.value).toBe(TOOLS_FOLDER);
		expect((await resolveReq()).article.ref.path.value).toContain("fragments/req.md");
		expect(await runtime().state()).toMatchObject({ enabled: true, status: "ready", catalogName: TOOLS_NAME });
		expect(fixture.current.catalogNameError(TOOLS_NAME, new Path(TOOLS_NAME))).toBe(
			t("workspace-tools.reserved-name"),
		);
	});

	test("lets the config update through when the new path cannot be registered", async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		await fixture.start(null);
		jest.spyOn(Workspace.prototype, "registerCatalog").mockRejectedValueOnce(new Error("the registry is broken"));

		await expect(configUpdated(TOOLS_REPOSITORY)).resolves.toBeUndefined();

		expect(await runtime().state()).toEqual({ enabled: false });
		expect(await resolveReq()).toBeNull();
		jest.restoreAllMocks();
	});

	test("on the client says the folder holds another repository when the path changes to one it does not hold", async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		await fixture.start(undefined, {}, "editor");
		const environment = jest.spyOn(env, "getExecutingEnvironment").mockReturnValue("web");

		await configUpdated("tools-group/other-tools");

		expect(toolsEntry()).toBeUndefined();
		expect(toolsEntry("other-tools").basePath.value).toBe(TOOLS_FOLDER);
		expect(await runtime().state()).toMatchObject({
			enabled: true,
			catalogName: "other-tools",
			status: "error",
			error: { kind: "mismatch", message: t("workspace-tools.error-mismatch") },
		});
		expect(await resolveReq()).toBeNull();

		const repo = toolsEntry("other-tools").repo;
		await repo.events.emit("fetch", { repo, force: false, error: "offline", remoteHeadChanged: false });
		expect(enabled(await runtime().state()).error.kind).toBe("mismatch");
		expect(await resolveReq()).toBeNull();
		environment.mockRestore();
	});

	test("on the client keeps the way into the catalog the folder holds, to publish its changes before a reload", async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		await fixture.start(undefined, {}, "editor");
		jest.spyOn(env, "getExecutingEnvironment").mockReturnValue("web");

		await configUpdated("tools-group/other-tools");

		const state = enabled(await runtime().state());
		expect(state.error.kind).toBe("mismatch");
		const pathname = await (await fixture.current.getContextlessCatalog("other-tools")).getPathname();
		expect(state.links).toEqual({
			catalog: pathname,
			fragments: expect.stringContaining(pathname),
			templates: expect.stringContaining(pathname),
		});
		expect(await runtime().reader.link("fragment", "req")).toEqual({
			pathname: expect.stringMatching(new RegExp(`^${pathname}/.*req`)),
		});
		expect(await runtime().reader.tree("fragment")).toEqual([]);
		expect(await resolveReq()).toBeNull();
	});

	test("on the client says why each reload during a mismatch was refused, and reads nothing of the folder", async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		const app = await fixture.start(undefined, {}, "editor");
		Reflect.set(reload, "_app", app);
		jest.spyOn(env, "getExecutingEnvironment").mockReturnValue("web");
		jest.spyOn(app.rp, "getSourceDatas").mockReturnValue([]);
		await configUpdated("tools-group/other-tools");
		const mismatch = enabled(await runtime().state()).error;
		const ctx = new TestContext();

		const refusalOf = async () =>
			((await reload.do({ ctx, confirmed: "unknown" })) as { refusal: ToolsError }).refusal;
		const first = await refusalOf();
		const second = await refusalOf();

		expect(first).toMatchObject({ kind: "reload", message: t("storage-not-connected") });
		expect(first.seq).toBeGreaterThan(mismatch.seq);
		expect(second.seq).toBeGreaterThan(first.seq);
		expect(enabled(await runtime().state()).status).toBe("error");
		expect(await resolveReq()).toBeNull();
	});

	test("does not take a tools folder that holds no repository for the tools catalog", async () => {
		fixture = new ToolsFixture({}, DOCS, "none");
		writeFiles(fixture.tools, { "stray.md": md("Stray", "stray"), ".git/config": "[core]\n" });
		await fixture.start();

		expect(await runtime().state()).toMatchObject({ onDisk: false, links: { catalog: null } });
		expect(await resolveReq()).toBeNull();
	});

	test("does not signal a change when the tools catalog is first loaded, and does when it is read again", async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		await fixture.start();
		const signal = jest.spyOn(runtime().invalidator, "contentChanged");

		await fixture.current.getContextlessCatalog(TOOLS_NAME);
		expect(signal).not.toHaveBeenCalled();

		await fixture.current.refreshCatalog(TOOLS_NAME);
		expect(signal).toHaveBeenCalled();
	});

	test("on the server keeps the old repository when its replacement has no GES address", async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		await fixture.start();

		await configUpdated("tools-group/other-tools");

		await waitFor(async () =>
			expect(enabled(await runtime().state()).error).toMatchObject({
				kind: "mismatch",
				message: t("workspace-tools.error-mismatch"),
			}),
		);
		expect(existsSync(join(fixture.tools, "fragments/req.md"))).toBe(true);
	});

	test("turns the feature off when the path is gone, frees the name, and keeps the files", async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		await fixture.start();

		await configUpdated(undefined);

		expect(toolsEntry()).toBeUndefined();
		expect(await runtime().state()).toEqual({ enabled: false });
		expect(await resolveReq()).toBeNull();
		expect(existsSync(join(fixture.tools, "fragments/req.md"))).toBe(true);
		expect(fixture.current.catalogNameError(TOOLS_NAME, new Path(TOOLS_NAME))).toBeNull();
		expect(fixture.current.folderOf(TOOLS_NAME)).toBeUndefined();
	});

	test("frees the old name when the path changes", async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		await fixture.start(undefined, {}, "editor");
		jest.spyOn(env, "getExecutingEnvironment").mockReturnValue("web");

		await configUpdated("tools-group/other-tools");

		expect(fixture.current.catalogNameError(TOOLS_NAME, new Path(TOOLS_NAME))).toBeNull();
		expect(fixture.current.catalogNameError("other-tools", new Path("other-tools"))).toBe(
			t("workspace-tools.reserved-name"),
		);
		jest.restoreAllMocks();
	});
});

const MOCK_SERVER = "localhost:8174";
const serverSource: GitSourceData = {
	sourceType: SourceType.gitLab,
	domain: MOCK_SERVER,
	protocol: "http",
	token: "",
	userEmail: "autopull",
	userName: "autopull",
};

describe("Cloning the workspace tools on the server", () => {
	const SERVED_NAME = "wt-handler";
	const SERVED = `${SERVED_GROUP}/${SERVED_NAME}`;
	let stopServing: () => void;

	beforeAll(() => {
		stopServing = serveRepository(SERVED_NAME, PUBLISHED);
	});

	afterAll(() => stopServing());

	afterEach(async () => {
		jest.restoreAllMocks();
		await fixture.dispose();
	});

	test("clones them with the server's credentials once the workspace is initialized", async () => {
		const serverCredentials = jest.spyOn(AutoPull, "getWebhookSourceData").mockReturnValue(serverSource);
		fixture = new ToolsFixture({}, DOCS, "none");

		await fixture.start(SERVED, { enterpriseCloud: { url: `http://${MOCK_SERVER}` } });

		await waitFor(async () => expect(enabled(await runtime().state()).status).toBe("ready"), { timeout: 20_000 });
		expect(serverCredentials).toHaveBeenCalledWith(MOCK_SERVER, SourceType.gitLab);
		expect(existsSync(join(fixture.tools, ".git"))).toBe(true);
		expect(toolsEntry(SERVED_NAME).basePath.value).toBe(TOOLS_FOLDER);
	});

	test("reports a clone that failed, with the error", async () => {
		jest.spyOn(AutoPull, "getWebhookSourceData").mockReturnValue(serverSource);
		fixture = new ToolsFixture({}, DOCS, "none");

		await fixture.start(`${SERVED_GROUP}/does-not-exist`, { enterpriseCloud: { url: `http://${MOCK_SERVER}` } });

		await waitFor(async () => expect(enabled(await runtime().state()).status).toBe("error"), { timeout: 20_000 });
		expect(enabled(await runtime().state()).error).toMatchObject({
			kind: "clone",
			message: expect.stringMatching(/\S/),
		});
		expect(existsSync(fixture.tools)).toBe(false);
	});

	test("reports a missing server token error without cloning when neither server token is configured", async () => {
		jest.spyOn(AutoPull, "getWebhookSourceData").mockReturnValue(null);
		const clone = jest.spyOn(Workspace.prototype, "cloneCatalog");
		fixture = new ToolsFixture({}, DOCS, "none");

		await fixture.start(SERVED, { enterpriseCloud: { url: `http://${MOCK_SERVER}` } });

		await waitFor(async () =>
			expect(await runtime().state()).toMatchObject({
				status: "error",
				onDisk: false,
				error: {
					kind: "clone",
					code: "no-access",
					message: t("workspace-tools.error-no-server-token"),
				},
			}),
		);
		expect(await runtime().state()).not.toHaveProperty("noSource");
		expect(await fixture.current.getFileStructure().articleScopes.get("workspace").notReady()).toMatchObject({
			state: "failed",
		});
		expect(clone).not.toHaveBeenCalled();
	});

	test("reports that it cannot clone without a GES address", async () => {
		fixture = new ToolsFixture({}, DOCS, "none");
		await fixture.start(SERVED);

		await waitFor(async () => expect(enabled(await runtime().state()).status).toBe("error"));
		expect(enabled(await runtime().state()).error).toMatchObject({
			kind: "clone",
			message: t("workspace-tools.error-no-server-source"),
		});
	});

	test("leaves a clone that the previous run left unfinished to finish, instead of starting another", async () => {
		const clone = jest.spyOn(Workspace.prototype, "cloneCatalog");
		fixture = new ToolsFixture({}, DOCS, "none");
		await fixture.start(null, { enterpriseCloud: { url: `http://${MOCK_SERVER}` } });
		let finish: () => void;
		jest.spyOn(GitStorage, "clone").mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
		const unfinished = cloneSubject(fixture.current.path(), SERVED_NAME);
		const data = { source: serverSource, group: SERVED_GROUP, name: SERVED_NAME };
		void fixture.app.rp.clone(fixture.current.getFileStructure(), new Path(TOOLS_FOLDER), unfinished, data);
		await waitFor(() => expect(finish).toBeDefined());
		try {
			fixture.current.yaml().set("toolsRepository", SERVED);
			await fixture.app.wm.setWorkspace(fixture.current.path());
			expect(await runtime().reader.resolve("fragment", "req")).toBeNull();
			await new Promise((resolve) => setTimeout(resolve, 100));

			expect(runtime().isCloning()).toBe(true);
			expect(enabled(await runtime().state()).status).toBe("cloning");
			expect(clone).not.toHaveBeenCalled();
		} finally {
			finish();
		}
	});
});
