import { createCommands } from "@app/commands";
import type Application from "@app/types/Application";
import getApp from "@app/web/app";
import type { ArticlePageProps } from "@components/Pages/models/Pages";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { ReadonlyArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import getPageLanguage from "@core-ui/getPageLanguage";
import Localizer from "@ext/localization/core/Localizer";
import CookieMock from "@ext/wordExport/tests/CookieMock";
import { resolve } from "path";

process.env.ROOT_PATH = resolve(__dirname, "getOpenGraphData_tests");
const p = (s: string) => new Path(s);
const dfp = new DiskFileProvider(p(process.env.ROOT_PATH));

const article = (props: string, body = "") => `---\n${props}\n---\n\n${body}`;

let app: Application;
let commands: ReturnType<typeof createCommands>;

// As the portal opens an address: the second segment is taken for a language when it is spelled like one.
const openPage = async (path: string) => {
	const language = Localizer.extract(path);
	const ctx = { ...(await app.contextFactory.fromWeb({ language })), cookie: new CookieMock("") };
	return (await commands.page.getPageData.do({ ctx, path, options: { mode: "read" } })) as ArticlePageProps;
};

const openGraphOf = async (path: string) => ((await openPage(path)).data as ReadonlyArticlePageData).openGraphData;

describe("what the portal says about a page to search engines", () => {
	beforeAll(async () => {
		await dfp.delete(p("."));
		await dfp.write(p("docs/.doc-root.yaml"), "title: Docs\nlanguage: ru\nsupportedLanguages:\n  - ru\n  - en\n");
		await dfp.write(p("docs/intro.md"), article("title: Введение", "## Обзор\n\nПервый абзац.\n\nВторой абзац.\n"));
		await dfp.write(p("docs/described.md"), article("title: С описанием\ndescription: Своё описание", "Текст.\n"));
		await dfp.write(p("docs/only-ru.md"), article("title: Только по-русски", "Текст.\n"));
		await dfp.write(p("docs/hidden-en.md"), article("title: Скрытый перевод", "Текст.\n"));
		await dfp.write(p("docs/en/_index.md"), "");
		await dfp.write(p("docs/en/intro.md"), article("title: Intro", "The first paragraph.\n"));
		await dfp.write(p("docs/en/only-ru.md"), article("order: 3"));
		await dfp.write(p("docs/en/hidden-en.md"), article("title: Hidden translation\nhidden: true", "Text.\n"));
		await dfp.write(p("kb/.doc-root.yaml"), "title: KB\n");
		await dfp.write(p("kb/it/_index.md"), article("title: IT"));
		await dfp.write(p("kb/it/vpn.md"), article("title: VPN", "Как подключиться.\n"));
		delete global.app;
		delete global.commands;
		delete global.config;
		app = await getApp();
		commands = createCommands(app);
	});

	afterAll(async () => {
		await dfp.delete(p("."));
		delete global.app;
		delete global.commands;
		delete global.config;
	});

	test("every language version of an article names all of them, the main one as the default", async () => {
		const alternates = [
			{ hreflang: "ru", pathname: "/docs/intro" },
			{ hreflang: "en", pathname: "/docs/en/intro" },
			{ hreflang: "x-default", pathname: "/docs/intro" },
		];

		expect((await openGraphOf("/docs/intro")).alternates).toEqual(alternates);
		expect((await openGraphOf("/docs/en/intro")).alternates).toEqual(alternates);
	});

	test("an article without a translation a reader can open names no language versions", async () => {
		expect((await openGraphOf("/docs/only-ru")).alternates).toEqual([]);
		expect((await openGraphOf("/docs/hidden-en")).alternates).toEqual([]);
	});

	test("the page language is the language of the address", async () => {
		expect(getPageLanguage(await openPage("/docs/intro"))).toBe("ru");
		expect(getPageLanguage(await openPage("/docs/en/intro"))).toBe("en");
	});

	test("a folder named like a language the catalog does not declare leaves the page in the catalog's language", async () => {
		const page = await openPage("/kb/it/vpn");

		expect(page.data.articleProps.title).toBe("VPN");
		expect(getPageLanguage(page)).toBe("ru");
	});

	test("a page of a catalog that is not there keeps the language pages had before", async () => {
		const page = await openPage("/nowhere/page");

		expect(page.data.catalogProps.notFound).toBe(true);
		expect(getPageLanguage(page)).toBe("ru");
	});

	test("an article without a description of its own is described by its first paragraph", async () => {
		expect((await openGraphOf("/docs/intro")).description).toBe("Первый абзац.");
		expect((await openGraphOf("/docs/en/intro")).description).toBe("The first paragraph.");
	});

	test("an article's own description is kept", async () => {
		expect((await openGraphOf("/docs/described")).description).toBe("Своё описание");
	});
});
