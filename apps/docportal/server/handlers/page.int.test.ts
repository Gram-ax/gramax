/**
 * @jest-environment node
 */

import type { CommandTree } from "@app/commands";
import { articleMd, createSandbox, docRoot, resetServerApp, startServerApp } from "@app/test/serverAccess";
import type Application from "@app/types/Application";
import type { ArticlePageProps } from "@components/Pages/models/Pages";
import t from "@ext/localization/locale/translate";
import { SETTINGS_STORAGE_KEY } from "@ext/settings/logic/cachedSettingsStore";
import DocportalApiRequest from "../logic/DocportalApiRequest";
import DocportalApiResponse from "../logic/DocportalApiResponse";
import { renderHtml } from "../ssr/ssr";
import ServerContext from "../types/ServerContext";
import page from "./page";

// Jest cannot load the portal's Bun CSS imports.
jest.mock("../ssr/ssr", () => ({
	renderHtml: jest.fn((isAdmin: boolean, { data }: ArticlePageProps) =>
		isAdmin ? "admin page" : (data.pageError?.kind ?? data.articleProps.title),
	),
}));

const settingsCookie = (language: string) =>
	`${SETTINGS_STORAGE_KEY}=${encodeURIComponent(JSON.stringify({ state: { values: { general: { language } } } }))}`;

describe("DocPortal page", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;

	const open = (pathname: string, headers?: HeadersInit) => {
		const url = new URL(`https://portal.example${pathname}`);
		const req = new DocportalApiRequest(new Request(url, { headers }));
		return page(new ServerContext(url, req, new DocportalApiResponse(new Response()), app, commands));
	};

	beforeAll(async () => {
		// The jest setup stubs a `window` for the node environment that has no storage, which the page reads.
		Object.defineProperty(window, "sessionStorage", {
			value: { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} },
			configurable: true,
		});
		sandbox = createSandbox({
			"docs/.doc-root.yaml": docRoot("docs", "language: ru\nsupportedLanguages:\n  - ru\n  - en"),
			"docs/article.md": articleMd("Статья"),
			"docs/en/_index.md": articleMd("English"),
			"docs/en/article.md": articleMd("Article"),
			"administration/.doc-root.yaml": docRoot("administration"),
			"administration/guide.md": articleMd("Guide"),
		});
		({ app, commands } = await startServerApp(sandbox.root));
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	test.each([
		["an article", "/docs/article", "Статья"],
		["an article in English", "/docs/en/article", "Article"],
		["an article of a catalog whose name starts with admin", "/administration/guide", "Guide"],
	])("%s answers 200", async (_page, pathname, shown) => {
		const response = await open(pathname);

		expect(response.status).toBe(200);
		expect(await response.text()).toBe(shown);
	});

	test.each([
		["browser language", "ru-RU", undefined, undefined, "ru", "Все изменения сохранены"],
		["saved preference", "en-US", settingsCookie("ru"), undefined, "ru", "Все изменения сохранены"],
		["explicit language", "ru-RU", settingsCookie("ru"), "en", "en", "All changes saved"],
		["invalid explicit language", "ru-RU", undefined, "constructor", "ru", "Все изменения сохранены"],
		["invalid browser language", "constructor", undefined, undefined, "en", "All changes saved"],
		["unsupported preference", "en-US", settingsCookie("fr"), undefined, "en", "All changes saved"],
		["malformed cookie", "en-US", `${SETTINGS_STORAGE_KEY}=%FF`, undefined, "en", "All changes saved"],
	])("uses %s for server-rendered UI and page settings", async (_, browser, cookie, explicit, language, label) => {
		const headers = new Headers({ "accept-language": browser });
		if (cookie) headers.set("cookie", cookie);
		if (explicit) headers.set("x-gramax-ui-language", explicit);
		jest.mocked(renderHtml).mockImplementationOnce((_isAdmin, data) =>
			JSON.stringify({
				language: data.context.settings.general.language,
				label: t("article.save-done"),
			}),
		);

		const response = await open("/docs/article", headers);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ language, label });
	});

	test.each([
		["a missing article", "/docs/no-such-article", "article-not-found"],
		["a missing article in English", "/docs/en/no-such-article", "article-not-found"],
		["a missing catalog", "/nowhere/page", "catalog-not-found"],
	])("%s answers 404 with the not-found page", async (_page, pathname, shown) => {
		const response = await open(pathname);

		expect(response.status).toBe(404);
		expect(await response.text()).toBe(shown);
	});

	test.each(["/admin", "/admin/"])(
		"%s answers 200 with the admin page, though no catalog is named admin",
		async (pathname) => {
			const response = await open(pathname);

			expect(response.status).toBe(200);
			expect(await response.text()).toBe("admin page");
		},
	);
});
