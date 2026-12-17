import { existsSync, readdirSync, readFileSync, renameSync } from "node:fs";
import { createCommands } from "@app/commands";
import searchCommand from "@app/commands/search/searchCommand";
import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import getApp from "@app/web/app";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import sendBug from "@ext/bugsnag/logic/sendBug";
import { addEvent } from "@ext/loggers/opentelemetry";
import { type CatalogCache, SearchCaches } from "@ext/serach/modulith/cache/SearchCaches";
import { ModulithService } from "@ext/serach/modulith/ModulithService";
import { SearchArticleParser } from "@ext/serach/modulith/parsing/SearchArticleParser";
import { ParseCacheWatchdogError } from "@ext/serach/modulith/reportParseCacheWatchdog";
import { Document, Packer, Paragraph } from "docx";
import { join, resolve } from "path";

jest.mock("@ext/loggers/opentelemetry", () => ({
	...jest.requireActual("@ext/loggers/opentelemetry"),
	addEvent: jest.fn(),
}));
// biome-ignore lint/style/useNamingConvention: the ES module flag jest reads
jest.mock("@ext/bugsnag/logic/sendBug", () => ({ __esModule: true, default: jest.fn(async () => undefined) }));

process.env.ROOT_PATH = resolve(__dirname, "search_cache_tests");
// A portal checks a random share of cache hits: off here, so that every test counts parses for sure.
process.env.GX_PARSE_CACHE_WATCHDOG = "0";
const p = (s: string) => new Path(s);
const dfp = new DiskFileProvider(p(process.env.ROOT_PATH));

const article = (title: string, body: string, props = "") => `---\ntitle: ${title}\n${props}---\n\n${body}`;
const docx = async (body: string) =>
	await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph(body)] }] }));
const schema = (title: string) => `users:\n  title: ${title}\n  fields:\n    id:\n      sqlType: int\n`;

const FIXTURE: Record<string, string> = {
	"docs/.doc-root.yaml": "title: docs\nurl: docs\n",
	"docs/section/_index.md": article("Section", "section text", "variables:\n  product: quokka\n"),
	"docs/section/embeds.md": article("Embeds", 'embeds text\n\n<fragment id="shared"/>'),
	"docs/section/linksFragment.md": article(
		"Links fragment",
		'links fragment text <fragment-link id="linked">tasmania</fragment-link>',
	),
	"docs/section/tabled.md": article("Tabled", "tabled text\n\n[db-table:users:./tables.yaml]"),
	"docs/section/tables.yaml": schema("wombat"),
	"docs/section/variable.md": article("Variable", "variable text {% $product %}"),
	"docs/section/attached.md": article("Attached", "see [report](report.docx)"),
	"docs/section/awaits.md": article("Awaits", 'awaits text\n\n<fragment id="later"/>'),
	"docs/section/includes.md": article(
		"Includes",
		"includes text\n\n[include:./included.md]\n\n[include:./coming.md]",
	),
	"docs/section/included.md": article("Included", "included text"),
	"docs/section/drawn.md": article("Drawn", "drawn text\n\n[mermaid:./flow.mermaid]"),
	"docs/section/flow.mermaid": "graph TD\n  A[Start] --> B[Finish]\n",
	"docs/plain.md": article("Plain", "plain text"),
	"docs/.gramax/fragments/shared.md": article("Shared", "fragment text platypus"),
	"docs/.gramax/fragments/linked.md": article("Linked", "linked fragment text kakapo"),
};
const ARTICLES = 11;

const parsed = jest.spyOn(SearchArticleParser.prototype, "createSearchArticle");
const parsedPaths = () => parsed.mock.calls.map((call) => (call[3] as Article).ref.path.value).sort();

let app: Application;
let running = false;

/** Persist the index and stop background work before restarting the app or removing its files. */
const stop = async () => {
	if (!running) return;
	running = false;
	const service: ModulithService = Reflect.get(app.searcherManager.getSearcher(), "_service");
	await service.terminate();
};

/** A fresh application on the same folders: what a restart of the portal or the editor sees. */
const start = async () => {
	await stop();
	delete global.app;
	delete global.commands;
	delete global.config;
	app = await getApp();
	running = true;
	createCommands(app);
	const config = (await app.wm.current().config()) as { enterprise?: { gesUrl?: string } };
	config.enterprise = { ...config.enterprise, gesUrl: "http://test-ges" };
	parsed.mockClear();
	await app.searcherManager.getSearcher().updateIndex({ force: true });
};

/** Writes the files and lets the workspace hear of them, as its file watcher would after a pull or a save. */
const edit = async (files: Record<string, string | Buffer>) => {
	for (const [path, content] of Object.entries(files)) await dfp.write(p(path), content);
	const workspace = app.wm.current();
	await workspace.refreshCatalog("docs");
	await workspace.events.emit("catalog-changed", {
		catalog: await workspace.getContextlessCatalog("docs"),
		items: [],
	});
	parsed.mockClear();
	await app.searcherManager.getSearcher().updateIndex({ force: true, catalogName: "docs" });
};

const cacheFileText = () => {
	const folder = join(process.env.ROOT_PATH, ".storage", ".search", "parse-cache");
	return readdirSync(folder, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8"))
		.join("\n");
};

const found = async (query: string) =>
	(await searchCommand.do({ ctx: new TestContext(), query, catalogName: "docs" }))
		.filter((result) => result.type === "article")
		.map((result) => result.refPath)
		.sort();

describe("Search on the parse cache", () => {
	beforeEach(async () => {
		await stop();
		await dfp.delete(p("."));
		for (const [path, content] of Object.entries(FIXTURE)) await dfp.write(p(path), content);
		await dfp.write(p("docs/section/report.docx"), await docx("kookaburra report"));
		await start();
	});

	afterAll(async () => {
		await stop();
		await dfp.delete(p("."));
		delete global.app;
		delete global.commands;
		delete global.config;
	});

	test("parses nothing after a restart, and finds what it found before", async () => {
		expect(parsedPaths()).toHaveLength(ARTICLES);

		await start();

		expect(parsedPaths()).toEqual([]);
		expect(await found("platypus")).toEqual(["docs/section/embeds.md"]);
		expect(await found("kookaburra")).toEqual(["docs/section/attached.md"]);
	});

	test("removes the folder of an older version and builds the index anew in its own", async () => {
		await stop();
		const storage = join(process.env.ROOT_PATH, ".storage");
		renameSync(join(storage, ".search"), join(storage, ".modulith"));

		await start();

		expect(parsedPaths()).toHaveLength(ARTICLES);
		expect(await found("platypus")).toEqual(["docs/section/embeds.md"]);
		// The old folder is deleted in the background, nobody waits for it.
		for (let i = 0; i < 50 && existsSync(join(storage, ".modulith")); i++)
			await new Promise((r) => setTimeout(r, 100));
		expect(existsSync(join(storage, ".modulith"))).toBe(false);
	});

	test("parses again only the articles that embed a changed fragment", async () => {
		await edit({ "docs/.gramax/fragments/shared.md": article("Shared", "fragment text echidna") });

		expect(parsedPaths()).toEqual(["docs/section/embeds.md"]);
		expect(await found("echidna")).toEqual(["docs/section/embeds.md"]);
	});

	test("takes from the cache an article that shows a fragment only through a link", async () => {
		await start();

		expect(parsedPaths()).toEqual([]);
		expect(await found("kakapo")).toEqual(["docs/section/linksFragment.md"]);

		await edit({ "docs/.gramax/fragments/linked.md": article("Linked", "linked fragment text kea") });

		expect(parsedPaths()).toEqual(["docs/section/linksFragment.md"]);
	});

	test("parses again only the articles that show a changed table schema", async () => {
		await edit({ "docs/section/tables.yaml": schema("numbat") });

		expect(parsedPaths()).toEqual(["docs/section/tabled.md"]);
		expect(await found("numbat")).toEqual(["docs/section/tabled.md"]);
	});

	test("parses again the articles of a section that read its changed props, and only them", async () => {
		await edit({
			"docs/section/_index.md": article("Section", "section text dingo", "variables:\n  product: emu\n"),
		});

		// The others of the section never asked for its props: their parse does not depend on them.
		expect(parsedPaths()).toEqual(["docs/section/_index.md", "docs/section/variable.md"]);
		expect(await found("dingo")).toEqual(["docs/section/_index.md"]);
	});

	test("parses again only an edited article", async () => {
		await edit({ "docs/plain.md": article("Plain", "plain text bilby") });

		expect(parsedPaths()).toEqual(["docs/plain.md"]);
		expect(await found("bilby")).toEqual(["docs/plain.md"]);
	});

	test("parses a moved article under its new address, and the old one leaves the search", async () => {
		await dfp.delete(p("docs/plain.md"));
		await edit({ "docs/moved.md": article("Plain", "plain text") });

		expect(parsedPaths()).toEqual(["docs/moved.md"]);
		expect(await found("plain")).toEqual(["docs/moved.md"]);
		expect(cacheFileText()).not.toContain("docs/plain");
	});

	test("drops a deleted article from the search, parsing nothing", async () => {
		expect(cacheFileText()).toContain("docs/plain");
		await dfp.delete(p("docs/plain.md"));
		await edit({});

		expect(parsedPaths()).toEqual([]);
		expect(await found("plain")).toEqual([]);
		expect(cacheFileText()).not.toContain("docs/plain");
		expect(cacheFileText()).toContain("docs/section/embeds");
	});

	test("parses a changed attachment again, but not the article that links it", async () => {
		await edit({ "docs/section/report.docx": await docx("cassowary report") });

		expect(parsedPaths()).toEqual([]);
		expect(await found("cassowary")).toEqual(["docs/section/attached.md"]);
	});

	test("parses again only the articles that embed a fragment that was not there", async () => {
		await edit({ "docs/.gramax/fragments/later.md": article("Later", "fragment text bandicoot") });

		expect(parsedPaths()).toEqual(["docs/section/awaits.md"]);
		expect(await found("bandicoot")).toEqual(["docs/section/awaits.md"]);
	});

	test("parses again an included article and the article that includes it", async () => {
		await edit({ "docs/section/included.md": article("Included", "included text wallaby") });

		// The search shows an included text under the included article only, but the parse of the other one reads it.
		expect(parsedPaths()).toEqual(["docs/section/included.md", "docs/section/includes.md"]);
		expect(await found("wallaby")).toEqual(["docs/section/included.md"]);
	});

	test("parses again the article that includes an article that was not there", async () => {
		await edit({ "docs/section/coming.md": article("Coming", "coming text koala") });

		expect(parsedPaths()).toEqual(["docs/section/coming.md", "docs/section/includes.md"]);
		expect(await found("koala")).toEqual(["docs/section/coming.md"]);
	});

	test("parses again only the article that draws a changed diagram file", async () => {
		await edit({ "docs/section/flow.mermaid": "graph TD\n  A[Start] --> B[Dugong]\n" });

		expect(parsedPaths()).toEqual(["docs/section/drawn.md"]);
		expect(await found("dugong")).toEqual(["docs/section/drawn.md"]);
	});

	test("takes from the cache an article whose diagram link names its file URL-encoded", async () => {
		await edit({
			"docs/section/spaced.md": article("Spaced", "spaced text\n\n[mermaid:./flow%20chart.mermaid]"),
			"docs/section/flow chart.mermaid": "graph TD\n  A[Start] --> B[Manatee]\n",
		});
		expect(await found("manatee")).toEqual(["docs/section/spaced.md"]);

		await start();

		expect(parsedPaths()).toEqual([]);
	});

	test("parses everything again when the catalog's language changes", async () => {
		await edit({ "docs/.doc-root.yaml": "title: docs\nurl: docs\nlanguage: en\n" });

		expect(parsedPaths()).toHaveLength(ARTICLES);
	});

	test("parses an article edited during a pass on the next look, not leaving its old text in the search", async () => {
		const service: ModulithService = Reflect.get(app.searcherManager.getSearcher(), "_service");
		const parse = SearchArticleParser.prototype.getSearchArticles;
		let editMeanwhile = async () => {
			editMeanwhile = async () => {};
			await dfp.write(p("docs/plain.md"), article("Plain", "plain text quoll"));
			const workspace = app.wm.current();
			await workspace.refreshCatalog("docs");
			const catalog = await workspace.getContextlessCatalog("docs");
			await Reflect.get(service, "_onCatalogChange").call(service, catalog, ["docs/plain.md"]);
		};
		// The window: the pass has read the catalog, the edit lands before the pass marks the catalog indexed.
		const window = jest
			.spyOn(SearchArticleParser.prototype, "getSearchArticles")
			.mockImplementation(async function (this: SearchArticleParser, ...args) {
				const parsed = await parse.apply(this, args);
				await editMeanwhile();
				return parsed;
			});
		try {
			await app.searcherManager.getSearcher().updateIndex({ force: true, catalogName: "docs" });
			// What opening the search asks next.
			await app.searcherManager.getSearcher().updateIndex({ catalogName: "docs" });
		} finally {
			window.mockRestore();
		}

		expect(await found("quoll")).toEqual(["docs/plain.md"]);
	});

	test("parses everything again under another recipe", async () => {
		const recipe = jest.spyOn(SearchArticleParser.prototype, "recipe").mockResolvedValue("another recipe");
		try {
			await start();

			expect(parsedPaths()).toHaveLength(ARTICLES);
		} finally {
			recipe.mockRestore();
		}
	});
});

describe("Checks of the parse cache", () => {
	const staleReports = () =>
		jest
			.mocked(addEvent)
			.mock.calls.filter(([name]) => name === "watchdog-stale")
			.map(([, , attributes]) => attributes);

	/** What reached Bugsnag: each report's error kind, grouping and metadata, as its `onError` writes them. */
	const bugReports = () =>
		jest.mocked(sendBug).mock.calls.map(([error, onError]) => {
			const event = { groupingHash: "", metadata: {} as Record<string, unknown> };
			const recorder = {
				...event,
				addMetadata: (section: string, value: unknown) => (event.metadata[section] = value),
			};
			onError?.(recorder as never, () => undefined);
			return {
				stale: error instanceof ParseCacheWatchdogError,
				grouping: recorder.groupingHash,
				...event.metadata,
			};
		});

	const service = (): ModulithService => Reflect.get(app.searcherManager.getSearcher(), "_service");

	/** The catalog's cache as the service holds it. */
	const docsCache = async (): Promise<CatalogCache> => {
		const caches: SearchCaches = Reflect.get(service(), "_options").caches;
		const loaded: Map<string, { cache: Promise<CatalogCache> }> = Reflect.get(caches, "_loaded");
		return await [...loaded.values()][0].cache;
	};

	/** A stale parse in the article's place, on the sources of the real one: what a parse that missed a source leaves. */
	const plantStale = async (logicPath: string): Promise<string> => {
		const cache = await docsCache();
		const [id, entry] = [...cache.entries()].find(([id]) => id.endsWith(logicPath));
		cache.put(id, { ...entry.value, title: "Wombatstale" }, { list: entry.dependencies, complete: true });
		return id;
	};

	const reindex = async () => {
		parsed.mockClear();
		jest.mocked(addEvent).mockClear();
		jest.mocked(sendBug).mockClear();
		await app.searcherManager.getSearcher().updateIndex({ force: true, catalogName: "docs" });
	};

	beforeEach(async () => {
		await stop();
		await dfp.delete(p("."));
		for (const [path, content] of Object.entries(FIXTURE)) await dfp.write(p(path), content);
		await dfp.write(p("docs/section/report.docx"), await docx("kookaburra report"));
		await start();
	});

	afterEach(() => {
		process.env.GX_PARSE_CACHE_WATCHDOG = "0";
	});

	afterAll(async () => {
		await stop();
		await dfp.delete(p("."));
		delete global.app;
		delete global.commands;
		delete global.config;
	});

	test("with GX_PARSE_CACHE_WATCHDOG parses every hit again, and a stale entry gives way to the fresh parse", async () => {
		process.env.GX_PARSE_CACHE_WATCHDOG = "1";
		await start();

		expect(parsedPaths()).toHaveLength(ARTICLES);
		expect(staleReports()).toEqual([]);

		const id = await plantStale("docs/plain");
		await reindex();

		expect(staleReports()).toEqual([{ catalog: "docs", articles: id }]);
		expect(await found("wombatstale")).toEqual([]);
		expect((await docsCache()).entries().get(id).value.title).toBe("Plain");
		expect(parsedPaths()).toHaveLength(ARTICLES);
	});

	test("checks a hit against table schemas read from their files, not from memory", async () => {
		process.env.GX_PARSE_CACHE_WATCHDOG = "1";
		await start();
		// A parse of the article leaves its schema in memory; then that memory goes wrong while the file stays.
		await edit({
			"docs/section/tabled.md": article("Tabled", "tabled text, edited\n\n[db-table:users:./tables.yaml]"),
		});
		const memory: Map<string, { tables: { title: string }[] }> = Reflect.get(app.tablesManager, "_tables");
		expect(memory.size).toBeGreaterThan(0);
		for (const { tables } of memory.values()) for (const table of tables) table.title = "Numbatmemory";

		await reindex();

		expect(staleReports()).toEqual([]);
		expect(await found("numbatmemory")).toEqual([]);
		expect(await found("wombat")).toEqual(["docs/section/tabled.md"]);
	});

	test("checks a share of the hits, and a stale one drops every catalog's cache and has the catalog parsed anew", async () => {
		delete process.env.GX_PARSE_CACHE_WATCHDOG;
		const none = () => false;
		const every = () => true;
		const checks = jest
			.spyOn(ModulithService.prototype as never, "_hitsWatchdogChecks")
			.mockReturnValue(none as never);
		const dropAll = jest.spyOn(SearchCaches.prototype, "dropAll");
		try {
			await start();

			expect(Reflect.get(service(), "_options").parseCacheWatchdog).toEqual({ share: 0.01, min: 1, max: 10 });
			expect(parsedPaths()).toEqual([]);

			const id = await plantStale("docs/plain");
			checks.mockReturnValue(every as never);
			await reindex();

			expect(staleReports()).toEqual([{ catalog: "docs", articles: id }]);
			// One report for the pass, the article by its logic path: no workspace path, no text.
			expect(bugReports()).toEqual([
				{
					stale: true,
					grouping: "parse-cache-watchdog",
					parseCacheWatchdog: { catalog: "docs", articles: ["docs/plain"] },
				},
			]);
			expect(dropAll).toHaveBeenCalledTimes(1);
			expect(await found("wombatstale")).toEqual([]);
			// Every hit checked, then the whole catalog parsed again on an empty cache.
			expect(parsedPaths()).toHaveLength(2 * ARTICLES);
			expect(cacheFileText()).not.toContain("Wombatstale");
		} finally {
			checks.mockRestore();
			dropAll.mockRestore();
		}
	});
});
