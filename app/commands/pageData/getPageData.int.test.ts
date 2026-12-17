import { createCommands } from "@app/commands";
import { getConfig } from "@app/config/AppConfig";
import * as environment from "@app/resolveModule/env";
import type Application from "@app/types/Application";
import getApp from "@app/web/app";
import type Context from "@core/Context/Context";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import type { ArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import SettingsResolver from "@ext/settings/logic/SettingsResolver";
import CookieMock from "@ext/wordExport/tests/CookieMock";
import { resolve } from "path";
import getWebFetchService from "../../../apps/web/src/logic/Api/getWebFetchService";
import getPageDataContext from "./getPageDataContext";

jest.mock("@ext/enterprise/notifications/logic/catalogResourceId", () => ({ catalogResourceId: () => "team/notes" }));

process.env.ROOT_PATH = resolve(__dirname, "getPageData_tests");
const p = (s: string) => new Path(s);
const dfp = new DiskFileProvider(p(process.env.ROOT_PATH));

const article = (title: string) => `---\ntitle: ${title}\n---\n\n${title.toLowerCase()} body`;

let app: Application;
let commands: ReturnType<typeof createCommands>;
// One reader across app restarts: the record lives in their cookie, not in the app.
let cookie: CookieMock;

const startApp = async () => {
	delete global.app;
	delete global.commands;
	delete global.config;
	app = await getApp();
	commands = createCommands(app);
};

const readerCtx = async (): Promise<Context> => ({
	...(await app.contextFactory.fromWeb({ language: "ru" })),
	cookie,
});

const openPage = async (path: string) =>
	((await commands.page.getPageData.do({ ctx: await readerCtx(), path })).data as ArticlePageData).articleProps;

// What the page does once the article is on screen.
const showPage = async (path: string) => {
	const { pathname } = await openPage(path);
	await commands.page.setLastVisitedArticle.do({ ctx: await readerCtx(), catalogName: "notes", pathname });
};

const catalogCard = async () =>
	(await commands.page.getHomePageData.do({ ctx: await readerCtx(), path: "/" })).data.catalogsLinks.find(
		(link) => link.name === "notes",
	);

// Jest runs as "docportal": catalogs are read-only and pages go through the read-only branch, as on docportal.
describe("page/getPageData", () => {
	beforeEach(async () => {
		await dfp.delete(p("."));
		await dfp.write(p("notes/.doc-root.yaml"), "title: Notes\n");
		await dfp.write(p("notes/keep.md"), article("Keep"));
		await dfp.write(p("notes/gone.md"), article("Gone"));
		cookie = new CookieMock("");
		await startApp();
	});

	afterAll(async () => {
		await dfp.delete(p("."));
		delete global.app;
		delete global.commands;
		delete global.config;
	});

	test("the page context includes only public AI settings", async () => {
		const portalAi = { enabled: true, apiUrl: "https://ai.example", instanceName: "test", token: "test-app-token" };
		const workspaceAi = { enabled: true, endpoint: "https://workspace-ai.example", token: "test-workspace-token" };
		const workspace = app.wm.current();
		workspace.yaml().set("settings", { services: { ai: workspaceAi } });
		const settings = new SettingsResolver({ ...getConfig(), portalAi }, app.settings.appStore);

		const context = await getPageDataContext({
			app: { ...app, settings },
			ctx: await readerCtx(),
			isArticle: false,
		});
		expect([
			context.appSettings?.services?.ai,
			context.settings.services?.ai,
			context.workspace.workspaces.find(({ path }) => path === workspace.path())?.settings?.services?.ai,
		]).toEqual([
			{ enabled: true, endpoint: "https://ai.example" },
			{ enabled: true, endpoint: "https://workspace-ai.example" },
			{ enabled: true, endpoint: "https://workspace-ai.example" },
		]);
		expect(workspace.yaml().get("settings")?.services?.ai?.token).toBe("test-workspace-token");
	});

	test("reading a page leaves the card on the article the reader was shown", async () => {
		await showPage("/notes/keep");

		await openPage("/notes/gone");

		expect((await catalogCard()).lastVisited).toBe("/notes/keep");
	});

	test("the portal keeps the requested catalog root alongside the first article it served", async () => {
		const opened = await openPage("/notes");
		expect(opened).toMatchObject({ requestedPath: "/notes", pathname: expect.stringMatching(/^\/notes\/.+/) });
		expect(opened.errorCode).toBeFalsy();
	});

	test("the catalog card opens the catalog once its remembered article is gone", async () => {
		await showPage("/notes/gone");
		await dfp.delete(p("notes/gone.md"));
		await startApp();

		const card = await catalogCard();
		expect(card.lastVisited).toBe("/notes/gone");

		expect((await openPage(card.lastVisited)).title).toBe("Keep");
		// Docportal passes the address on without its leading slash.
		expect((await openPage("notes/gone")).title).toBe("Keep");
	});

	test("opening a notification about the missing last-visited article shows the article 404", async () => {
		await showPage("/notes/gone");
		await dfp.delete(p("notes/gone.md"));
		await startApp();

		const ctx = await readerCtx();
		const target = await commands.enterprise.notifications.resolve.do({
			ctx,
			resourceId: "team/notes",
			path: "gone.md",
		});
		if (target.kind !== "notFound") throw new Error("Expected the missing article link");
		const url = new URL(target.pathname, "https://portal.test");
		const command = commands.page.getPageData;
		const result = await command.do(
			command.params(ctx, { path: url.pathname, ...Object.fromEntries(url.searchParams) }, undefined),
		);
		expect((result.data as ArticlePageData).articleProps.errorCode).toBe(404);
		expect((await openPage((await catalogCard()).lastVisited)).title).toBe("Keep");
	});

	test("the editor distinguishes a missing notification target from opening the remembered catalog card", async () => {
		const pathname = RouterPathProvider.getPathname({
			catalogName: "notes",
			itemLogicPath: ["notes", "gone"],
		}).value;
		await commands.page.setLastVisitedArticle.do({ ctx: await readerCtx(), catalogName: "notes", pathname });
		await dfp.delete(p("notes/gone.md"));
		await startApp();
		const editor = jest.spyOn(environment, "getExecutingEnvironment").mockReturnValue("web");
		try {
			const ctx = await readerCtx();
			const exact = await commands.page.getPageData.do({ ctx, path: pathname, exactArticle: true });
			expect((exact.data as ArticlePageData).articleProps.errorCode).toBe(404);
			expect((await openPage(pathname)).title).toBe("Keep");
		} finally {
			editor.mockRestore();
		}
	});

	// A catalog behind a repository spells its group with an encoded slash in every address.
	test("the article on screen reaches the card with its address as it is", async () => {
		const pathname = "/gitlab.example.com/gx%2Ftest/notes/master/-/keep";

		const url = new ApiUrlCreator("", "notes").setLastVisitedArticle();
		await getWebFetchService(() => "/")(url, JSON.stringify({ pathname }), MimeTypes.json);

		expect((await catalogCard()).lastVisited).toBe(pathname);
	});

	test("a link to a missing article other than the remembered one stays a 404", async () => {
		await showPage("/notes/keep");

		const opened = await openPage("/notes/nowhere");

		expect(opened.errorCode).toBe(404);
	});
});
