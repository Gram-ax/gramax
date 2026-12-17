/**
 * Smoke for the pages `gramax-cli build` writes, run against the built CLI (`apps/cli/dist`): the set of
 * pages, and in each one its article, its data, its navigation and the context it hydrates with.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { buildSite, listSiteFiles, prepareBuiltCli, writeArticle } from "../../../__testutils__/builtCli";

const sandbox = join(tmpdir(), `cli-pages-${Date.now()}-${process.pid}`);

type NavItem = { pathname: string; isCurrentLink: boolean; items?: NavItem[] };

interface Page {
	title: string;
	htmlLang: string;
	base: string;
	dataJs: string;
	body: string;
	logicPath: string;
	errorCode?: number;
	contentLanguage: string | null;
	workspace: { current: string; workspaces: { path: string }[] };
	nav: { pathname: string; isCurrent: boolean }[];
}

const build = (source: string) => {
	const out = join(sandbox, `out-${relative(sandbox, source).replaceAll("/", "-")}`);
	buildSite(source, out);
	return out;
};

const listPages = (out: string) => listSiteFiles(out, out, (name) => name.endsWith(".html"));

const flattenNav = (items: NavItem[]): Page["nav"] =>
	items.flatMap((item) => [
		{ pathname: item.pathname, isCurrent: item.isCurrentLink },
		...flattenNav(item.items ?? []),
	]);

const readPage = (out: string, file: string): Page => {
	const html = readFileSync(join(out, file), "utf8");
	const match = (pattern: RegExp) => {
		const found = html.match(pattern);
		if (!found) throw new Error(`${file}: no ${pattern}`);
		return found[1];
	};
	const initialData = JSON.parse(
		match(/window\.__INITIAL_DATA__ = (.*?)<\/script>/s)
			.trim()
			.replace(/;$/, ""),
	);
	const { articlePageData } = initialData.data;

	return {
		title: match(/<title>(.*?)<\/title>/),
		htmlLang: match(/<html lang="([^"]*)"/),
		base: match(/<base href="([^"]*)"/),
		dataJs: match(/<script src="([^"]*\/data\.\w+\.js)"/),
		body: match(/<body[^>]*>(.*)<\/body>/s),
		logicPath: articlePageData.articleProps.logicPath,
		errorCode: articlePageData.articleProps.errorCode,
		contentLanguage: initialData.context.language.content,
		workspace: initialData.context.workspace,
		nav: flattenNav(articlePageData.itemLinks),
	};
};

const navOf = (page: Page) => page.nav.map(({ pathname }) => pathname);
const currentOf = (page: Page) => page.nav.filter(({ isCurrent }) => isCurrent).map(({ pathname }) => pathname);
const baseFor = (file: string) => `./${"../".repeat(file.split("/").length - 1)}.`;

const expectStaticContext = (out: string, page: Page) => {
	expect(page.workspace.current).toBe("/");
	expect(page.workspace.workspaces).toHaveLength(1);
	expect(page.workspace.workspaces[0].path).toBe("/");
	expect(existsSync(join(out, page.dataJs))).toBe(true);
};

beforeAll(() => {
	prepareBuiltCli();
	rmSync(sandbox, { recursive: true, force: true });
	mkdirSync(sandbox, { recursive: true });
}, 600_000);

afterAll(() => rmSync(sandbox, { recursive: true, force: true }));

describe("gramax-cli build pages", () => {
	test("renders the site logo and link from gramax.config.yaml", () => {
		const source = join(sandbox, "ws", "branded");
		const imageUrl = "/media/images/return.svg";
		const linkUrl = "https://docs.example.test/";
		writeArticle(join(source, "intro.md"), "Intro", "Intro body");
		writeFileSync(join(source, ".doc-root.yaml"), "title: Branded docs\n");
		writeFileSync(
			join(source, "gramax.config.yaml"),
			`build:\n  logo:\n    imageUrl: '${imageUrl}'\n    linkUrl: '${linkUrl}'\n`,
		);

		const env = jest.replaceProperty(process, "env", {
			...process.env,
			LOGO_IMAGE_URL: undefined,
			LOGO_LINK_URL: undefined,
		});
		try {
			const page = readPage(build(source), "branded/intro/index.html");
			expect(page.body).toContain(`src="${imageUrl}"`);
			expect(page.body).toContain(`href="${linkUrl}"`);
		} finally {
			env.restore();
		}
	}, 180_000);

	test("writes a page per article with its own content, data and navigation", () => {
		const source = join(sandbox, "ws", "docs");
		mkdirSync(source, { recursive: true });
		writeFileSync(join(source, ".doc-root.yaml"), "title: Docs\n");
		const articles = [
			["intro", "Intro"],
			["guide", "Guide"],
			["guide/install", "Install"],
			["guide/advanced", "Advanced"],
			["guide/advanced/tuning", "Tuning"],
			["faq", "FAQ"],
		];
		for (const [path, title] of articles) {
			const isCategory = articles.some(([other]) => other.startsWith(`${path}/`));
			writeArticle(join(source, isCategory ? `${path}/_index.md` : `${path}.md`), title, `${title} body`);
		}

		const out = build(source);

		expect(listPages(out)).toEqual(
			[
				"404.html",
				"docs/index.html",
				"index.html",
				...articles.map(([path]) => `docs/${path}/index.html`),
			].sort(),
		);
		expect(readFileSync(join(out, "index.html"), "utf8")).toContain('url=./docs"');

		const nav = [
			"docs/faq",
			"docs/intro",
			"docs/guide",
			"docs/guide/install",
			"docs/guide/advanced",
			"docs/guide/advanced/tuning",
		];
		for (const [path, title] of articles) {
			const file = `docs/${path}/index.html`;
			const page = readPage(out, file);
			expect(page.title).toBe(`${title} | Docs`);
			expect(page.body).toContain(`${title} body`);
			expect(page.logicPath).toBe(`docs/${path}`);
			expect(page.base).toBe(baseFor(file));
			expect(navOf(page)).toEqual(nav);
			expect(currentOf(page)).toEqual([`docs/${path}`]);
			expectStaticContext(out, page);
		}

		const home = readPage(out, "docs/index.html");
		expect(home.title).toBe("FAQ | Docs");
		expect(home.body).toContain("FAQ body");
		expect(home.logicPath).toBe("docs");
		expect(home.base).toBe(baseFor("docs/index.html"));
		expect(currentOf(home)).toEqual(["docs/faq"]);
		expectStaticContext(out, home);

		const notFound = readPage(out, "404.html");
		expect(notFound.errorCode).toBe(404);
		expect(notFound.base).toBe("/");
		expect(navOf(notFound)).toEqual(nav);
		expect(currentOf(notFound)).toEqual([]);
		expectStaticContext(out, notFound);
	}, 180_000);

	test("writes the pages of every language with that language's content and navigation", () => {
		const source = join(sandbox, "ws", "multi");
		mkdirSync(source, { recursive: true });
		writeFileSync(
			join(source, ".doc-root.yaml"),
			"title: Multi\nlanguage: ru\nsupportedLanguages:\n  - ru\n  - en\n",
		);
		writeArticle(join(source, "intro.md"), "Введение", "Текст ru");
		writeArticle(join(source, "guide/_index.md"), "Руководство", "Раздел ru");
		writeArticle(join(source, "guide/install.md"), "Установка", "Установка ru");
		writeArticle(join(source, "en/_index.md"), "Multi EN", "Root en");
		writeArticle(join(source, "en/intro.md"), "Intro EN", "Text en");
		writeArticle(join(source, "en/guide/_index.md"), "Guide EN", "Section en");
		writeArticle(join(source, "en/guide/install.md"), "Install EN", "Install en");

		const out = build(source);

		expect(listPages(out)).toEqual(
			[
				"404.html",
				"en/404.html",
				"index.html",
				"multi/index.html",
				"multi/intro/index.html",
				"multi/guide/index.html",
				"multi/guide/install/index.html",
				"multi/en/index.html",
				"multi/en/intro/index.html",
				"multi/en/guide/index.html",
				"multi/en/guide/install/index.html",
			].sort(),
		);

		const languages = [
			{
				language: "ru",
				prefix: "multi",
				pages: [
					["intro", "Введение", "Текст ru"],
					["guide", "Руководство", "Раздел ru"],
					["guide/install", "Установка", "Установка ru"],
				],
				home: "Введение",
				notFound: "404.html",
			},
			{
				language: "en",
				prefix: "multi/en",
				pages: [
					["intro", "Intro EN", "Text en"],
					["guide", "Guide EN", "Section en"],
					["guide/install", "Install EN", "Install en"],
				],
				home: "Intro EN",
				notFound: "en/404.html",
			},
		];

		for (const { language, prefix, pages, home, notFound } of languages) {
			const nav = pages.map(([path]) => `${prefix}/${path}`);
			const expectLanguage = (page: Page) => {
				expect(page.htmlLang).toBe(language);
				expect(page.contentLanguage).toBe(language);
				expect(navOf(page)).toEqual(nav);
				expectStaticContext(out, page);
			};

			for (const [path, title, body] of pages) {
				const page = readPage(out, `${prefix}/${path}/index.html`);
				expect(page.title).toBe(`${title} | Multi`);
				expect(page.body).toContain(body);
				expect(page.logicPath).toBe(`${prefix}/${path}`);
				expect(currentOf(page)).toEqual([`${prefix}/${path}`]);
				expectLanguage(page);
			}

			const homePage = readPage(out, `${prefix}/index.html`);
			expect(homePage.title).toBe(`${home} | Multi`);
			expect(homePage.logicPath).toBe(prefix);
			expect(currentOf(homePage)).toEqual([`${prefix}/intro`]);
			expectLanguage(homePage);

			const notFoundPage = readPage(out, notFound);
			expect(notFoundPage.errorCode).toBe(404);
			expect(notFoundPage.logicPath).toBe(prefix);
			expect(currentOf(notFoundPage)).toEqual([]);
			expectLanguage(notFoundPage);
		}
	}, 180_000);
});
