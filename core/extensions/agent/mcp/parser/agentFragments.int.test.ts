import { type CommandTree, createCommands } from "@app/commands";
import getApp from "@app/node/app";
import Context from "@app/test/TestContext";
import type Application from "@app/types/Application";
import Path from "@core/FileProvider/Path/Path";
import { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import getItemRef from "@ext/workspace/test/getItemRef";
import { agentConfig } from "../../core/agentConfig";
import type { AgentMode } from "../../core/agentMode";
import type { ToolExecutionContext } from "../tool";
import { runDeleteCatalogItem } from "../tools/deleteCatalogItem";
import { runGetNavigation } from "../tools/getNavigation";
import { runReadCatalogItem } from "../tools/readCatalogItem";
import { runSearchCatalogs } from "../tools/searchCatalogs";
import { runWriteCatalogItem } from "../tools/writeCatalogItem";
import { updateCatalogItem } from "../utils/catalogItem";
import { CatalogItemLookup } from "../utils/catalogPaths";
import { LinkAdapter } from "./adapters/linkAdapter";
import { AgentArticleParser } from "./agentArticleParser";

let app: Application;
let commands: CommandTree;
let mockMode: AgentMode = "full";

jest.mock("../../core/agentMode", () => ({ getAgentMode: () => mockMode }));

beforeAll(async () => {
	app = await getApp();
	commands = createCommands(app);
}, 60000);

afterEach(() => {
	jest.restoreAllMocks();
	mockMode = "full";
});

const TABLE = "| Характеристика | 160 |\n|---|---|\n| V-образный коннектор, мм² | 16–70 |";

const fragmentArticle = (catalog: ContextualCatalog, id: string, title: string, body: string) => {
	const fs = app.wm.current().getFileStructure();
	const path = catalog.basePath.join(new Path(`.gramax/fragments/${id}.md`));
	const article = new Article({
		ref: fs.fp.getItemRef(path),
		parent: null,
		props: { title },
		content: body,
		logicPath: path.stripExtension,
		fs,
		lastModified: 0,
	});
	jest.spyOn(article, "updateContent").mockResolvedValue();
	jest.spyOn(article, "updateProps").mockResolvedValue(article);
	return article;
};

const open = async (storedBody: string, fragments: Article[] = []) => {
	const ctx = new Context();
	const catalog = await app.wm.current().getCatalog("MarkdownCatalog", ctx);
	const provider = catalog.customProviders.fragmentProvider;
	const byId = (id: string) => fragments.find((fragment) => fragment.ref.path.name === id);
	jest.spyOn(provider, "getArticle").mockImplementation(async (id) => byId(id));
	jest.spyOn(provider, "findArticleByPath").mockImplementation(async (path) =>
		fragments.find((fragment) => fragment.ref.path.value === path.value),
	);
	const item = catalog.findItemByItemRef<Article>(getItemRef(catalog, "category/emptyArticle.md"));
	jest.spyOn(item, "getContent").mockResolvedValue(storedBody);
	const save = jest.spyOn(item, "updateContent").mockResolvedValue();
	jest.spyOn(item, "updateProps").mockResolvedValue(item);
	const parser = await AgentArticleParser.open(app, ctx, commands, catalog, item);
	const write = (content: string) => updateCatalogItem(app, ctx, catalog, item, parser, content);
	return { ctx, catalog, parser, save, write };
};

describe("Fragments in the agent view of an article", () => {
	test("show the title and the text of the fragment in place of its tag", async () => {
		const { catalog } = await open("");
		const terminals = fragmentArticle(catalog, "pvr", "Вертикальные клеммы ПВР", TABLE);
		const { parser } = await open('До\n\n<fragment id="pvr" />\n\nПосле\n', [terminals]);

		expect(await parser.getBodyForAgent()).toBe(
			`До\n\n<fragment id="pvr" title="Вертикальные клеммы ПВР" href="MarkdownCatalog/@fragments/pvr">\n${TABLE}\n</fragment>\n\nПосле\n`,
		);
	});

	test("show a fragment written in the legacy syntax", async () => {
		const { catalog } = await open("");
		const terminals = fragmentArticle(catalog, "pvr", "Клеммы", "Текст клемм");

		const { parser } = await open("[fragment:pvr]\n", [terminals]);

		expect(await parser.getMarkdownForAgent()).toContain("Текст клемм\n</fragment>");
	});

	test("say why a fragment is missing, without any text to look it up by", async () => {
		const { parser } = await open('<fragment id="nope" />\n');

		const markdown = await parser.getBodyForAgent();

		expect(markdown).toMatch(/^<fragment id="nope" error="[^"]+" \/>\n$/);
		expect(markdown).not.toContain("</fragment>");
	});

	test("show the text of a fragment on the docportal without its address, with a nested fragment as plain text", async () => {
		const { catalog } = await open("");
		const inner = fragmentArticle(catalog, "b", "Б", "## Внутри\n\nТекст Б");
		const outer = fragmentArticle(catalog, "a", "А", 'Начало\n\n<fragment id="b" />\n\nКонец');
		mockMode = "readOnly";
		const { parser } = await open('## Подключение\n\n<fragment id="a" />\n', [outer, inner]);

		expect(await parser.getBodyForAgent()).toBe(
			'## Подключение\n\n<fragment title="А">\nНачало\n\n## Внутри\n\nТекст Б\n\nКонец\n</fragment>\n',
		);
		expect((await parser.getHeadingHierarchy()).map(({ title }) => title)).toEqual(["Подключение"]);
	});

	test("keep the headings of a fragment out of the headings of the article", async () => {
		const { catalog } = await open("");
		const terminals = fragmentArticle(catalog, "pvr", "Клеммы", "## Внутри фрагмента\n\nТекст");
		const { parser } = await open('## Подключение\n\n<fragment id="pvr" />\n', [terminals]);

		const headings = await parser.getHeadingHierarchy();

		expect(headings.map(({ title }) => title)).toEqual(["Подключение"]);
	});
});

describe("Writing an article with fragments", () => {
	test("puts the original tag back and leaves the fragment alone when only the text around it changed", async () => {
		const { catalog } = await open("");
		const terminals = fragmentArticle(catalog, "pvr", "Клеммы", TABLE);
		const stored = 'Подключение\n\n[fragment:pvr]\n\n<fragment id="pvr"  type="catalog"/>\n';
		const { parser, save, write } = await open(stored, [terminals]);

		const { fragments } = await write(`${await parser.getMarkdownForAgent()}\nПро заземление\n`);

		expect(save).toHaveBeenCalledWith(`${stored}\nПро заземление\n`);
		expect(terminals.updateContent).not.toHaveBeenCalled();
		expect(fragments).toEqual([]);
	});

	test("saves the text edited inside a block to the fragment and keeps its tag in the article", async () => {
		const { catalog } = await open("");
		const terminals = fragmentArticle(catalog, "pvr", "Клеммы", "Момент затяжки 10 Н·м");
		const { parser, save, write } = await open('<fragment id="pvr" />\n', [terminals]);

		const markdown = await parser.getMarkdownForAgent();
		const { fragments } = await write(markdown.replace("10 Н·м", "12 Н·м"));

		expect(terminals.updateContent).toHaveBeenCalledWith("Момент затяжки 12 Н·м");
		expect(terminals.props.title).toBe("Клеммы");
		expect(save).toHaveBeenCalledWith('<fragment id="pvr" />\n');
		expect(fragments.map(({ address }) => address.asAgentJSON().itemPath)).toEqual(["@fragments/pvr"]);
	});

	test("leaves the fragment alone when a fragment link stands before its block", async () => {
		const { catalog } = await open("");
		const terminals = fragmentArticle(catalog, "pvr", "Клеммы", "Текст клемм");
		const stored = '<fragment-link id="pvr">Клеммы</fragment-link>\n\nСхема\n\n<fragment id="pvr" />\n';
		const { parser, save, write } = await open(stored, [terminals]);

		await write(`${await parser.getMarkdownForAgent()}\nДобавка\n`);

		expect(save).toHaveBeenCalledWith(`${stored}\nДобавка\n`);
		expect(terminals.updateContent).not.toHaveBeenCalled();
	});

	test("keeps fragment tags inside code as they are written", async () => {
		const { catalog } = await open("");
		const terminals = fragmentArticle(catalog, "pvr", "Клеммы", "Текст клемм");
		const stored =
			'```markdown\n<fragment id="pvr" />\n<fragment title="Пример">пример</fragment>\n```\n\nТег `<fragment id="pvr" />` в строке\n';
		const { parser, save, write } = await open(stored, [terminals]);

		const { fragments } = await write(await parser.getMarkdownForAgent());

		expect(await parser.getBodyForAgent()).toBe(stored);
		expect(save).toHaveBeenCalledWith(stored);
		expect(terminals.updateContent).not.toHaveBeenCalled();
		expect(fragments).toEqual([]);
	});

	test("refuses two different texts for one fragment", async () => {
		const { catalog } = await open("");
		const terminals = fragmentArticle(catalog, "pvr", "Клеммы", "Текст");
		const { parser, write } = await open('<fragment id="pvr" />\n\n<fragment id="pvr" />\n', [terminals]);

		const markdown = await parser.getMarkdownForAgent();
		const blocks = markdown.split("Текст");

		await expect(write(`${blocks[0]}Один${blocks[1]}Другой${blocks[2]}`)).rejects.toThrow(/more than once/);
		expect(terminals.updateContent).not.toHaveBeenCalled();
	});

	describe("with a fragment inside a fragment", () => {
		const INNER_TAG = '<fragment id="b" title="Б" href="MarkdownCatalog/@fragments/b" />';

		const nested = async () => {
			const { catalog } = await open("");
			const inner = fragmentArticle(catalog, "b", "Б", "Текст Б");
			const outer = fragmentArticle(catalog, "a", "А", 'Начало\n\n<fragment id="b" />\n\nКонец');
			const opened = await open('<fragment id="a" />\n', [outer, inner]);
			return { ...opened, inner, outer, markdown: await opened.parser.getMarkdownForAgent() };
		};

		test("shows the nested fragment as a tag without its text", async () => {
			const { markdown } = await nested();

			expect(markdown).toContain(`Начало\n\n${INNER_TAG}\n\nКонец\n</fragment>`);
			expect(markdown).not.toContain("Текст Б");
		});

		test("writes the article back without touching either fragment", async () => {
			const { inner, outer, save, write, markdown } = await nested();

			await write(`${markdown}\nДобавка\n`);

			expect(save).toHaveBeenCalledWith('<fragment id="a" />\n\nДобавка\n');
			expect(outer.updateContent).not.toHaveBeenCalled();
			expect(inner.updateContent).not.toHaveBeenCalled();
		});

		test("saves an edit of the outer fragment and keeps the nested tag in it", async () => {
			const { inner, outer, write, markdown } = await nested();

			await write(markdown.replace("Конец", "Финал"));

			expect(outer.updateContent).toHaveBeenCalledWith('Начало\n\n<fragment id="b" />\n\nФинал');
			expect(inner.updateContent).not.toHaveBeenCalled();
		});
	});

	test("creates a catalog fragment from a block without an id", async () => {
		const { catalog } = await open("");
		const created = fragmentArticle(catalog, "new", "Гарантия", "");
		const create = jest.spyOn(catalog.customProviders.fragmentProvider, "create").mockImplementation(async (id) => {
			Reflect.set(created.ref, "path", created.ref.path.parentDirectoryPath.join(new Path(`${id}.md`)));
			return created;
		});
		const { save, write } = await open("Текст\n", [created]);

		await write('Текст\n\n<fragment title="Гарантия">\nДва года\n</fragment>\n');

		const id = create.mock.calls[0]![0];
		expect(create).toHaveBeenCalledWith(
			id,
			expect.anything(),
			app.formatter,
			expect.anything(),
			app.parser,
			expect.anything(),
			{
				title: "Гарантия",
			},
		);
		expect(created.updateContent).toHaveBeenCalledWith("Два года");
		expect(save).toHaveBeenCalledWith(`Текст\n\n<fragment id="${id}" />\n`);
	});
});

describe("Fragment as a catalog item", () => {
	const usingArticle = {
		catalogName: "MarkdownCatalog",
		itemPath: "category/emptyArticle",
		title: expect.any(String),
	};

	const withFragment = async () => {
		jest.spyOn(CatalogItemLookup, "canRead").mockReturnValue(true);
		const { catalog } = await open("");
		const terminals = fragmentArticle(catalog, "pvr", "Клеммы", "Текст клемм");
		jest.spyOn(catalog.customProviders.fragmentProvider, "getArticleList").mockResolvedValue([terminals]);
		const { ctx } = await open('<fragment id="pvr" />\n', [terminals]);
		const run = (input: unknown) => ({ input, app, ctx, commands, tools: [] }) as ToolExecutionContext;
		return { catalog, terminals, run };
	};

	test("is read by its address with the count of the articles it is shown in", async () => {
		const { run } = await withFragment();

		const read = await runReadCatalogItem(run({ catalogName: "MarkdownCatalog", itemPath: "@fragments/pvr" }));

		expect(read).toMatchObject({
			ok: true,
			data: {
				itemPath: "@fragments/pvr",
				content: expect.stringContaining("Текст клемм"),
				usage: { articles: 1, catalogs: 1 },
			},
		});
		expect(read).not.toHaveProperty("data.usedIn");
	});

	test("is not read by its address on the docportal", async () => {
		const { run } = await withFragment();
		mockMode = "readOnly";

		const read = await runReadCatalogItem(run({ catalogName: "MarkdownCatalog", itemPath: "@fragments/pvr" }));

		expect(read).toMatchObject({ ok: false });
	});

	test("is not searched by its address on the docportal", async () => {
		const { run } = await withFragment();
		mockMode = "readOnly";

		const found = await runSearchCatalogs(run({ fragment: "MarkdownCatalog/@fragments/pvr" }));

		expect(found).toMatchObject({ ok: false });
	});

	test("says the count of its articles is incomplete when counting ran out of time", async () => {
		const { run } = await withFragment();
		const deadline = jest.replaceProperty(agentConfig, "searchScanDeadlineMs", -1);

		const read = await runReadCatalogItem(run({ catalogName: "MarkdownCatalog", itemPath: "@fragments/pvr" }));
		deadline.restore();

		expect(read).toMatchObject({ ok: true, data: { usage: { incomplete: true } } });
	});

	test("is edited in the block of an article and reports the count of the articles it changed", async () => {
		const { run } = await withFragment();
		const article = { catalogName: "MarkdownCatalog", itemPath: "category/emptyArticle" };
		const read = await runReadCatalogItem(run(article));
		const content = (read as { data: { content: string } }).data.content.replace("Текст клемм", "Новые клеммы");

		const written = await runWriteCatalogItem({
			...run({ ...article, content }),
			openCatalogName: "MarkdownCatalog",
			openItemPath: "category/emptyArticle",
		});

		expect(written).toMatchObject({
			ok: true,
			refreshPage: true,
			data: {
				changedFragments: [{ itemPath: "@fragments/pvr", usage: { articles: 1, catalogs: 1 } }],
			},
		});
	});

	test("reports the files copied into its block in its own entry of the changed fragments", async () => {
		const { run, terminals } = await withFragment();
		const copied = { from: "docs/other/@resources/r1", to: "@resources/r1" };
		const applyLinks = LinkAdapter.prototype.applyAgentViewToStorage;
		jest.spyOn(LinkAdapter.prototype, "applyAgentViewToStorage").mockImplementation(async function (
			this: LinkAdapter,
			markdown,
			context,
		) {
			if (context.item === terminals) context.copiedFiles.push(copied);
			return applyLinks.call(this, markdown, context);
		});
		const article = { catalogName: "MarkdownCatalog", itemPath: "category/emptyArticle" };
		const read = await runReadCatalogItem(run(article));
		const content = (read as { data: { content: string } }).data.content.replace("Текст клемм", "Новые клеммы");

		const written = await runWriteCatalogItem(run({ ...article, content }));

		expect(written).toMatchObject({
			ok: true,
			data: { changedFragments: [{ itemPath: "@fragments/pvr", copiedFiles: [copied] }] },
		});
		expect(written).not.toHaveProperty("data.copiedFiles");
	});

	test("is not listed in the navigation of the catalog", async () => {
		const { run } = await withFragment();

		const navigation = await runGetNavigation(run({ catalogName: "MarkdownCatalog" }));

		expect(navigation).toMatchObject({ ok: true });
		expect(navigation).not.toMatchObject({ data: { navigationTree: expect.stringContaining("@fragments") } });
	});

	test("lists the articles it is shown in through the search by its address", async () => {
		const { run } = await withFragment();

		const found = await runSearchCatalogs(run({ fragment: "MarkdownCatalog/@fragments/pvr" }));

		expect(found).toMatchObject({ ok: true, data: { hits: [usingArticle] } });
		expect(found).not.toHaveProperty("data.hasMore");
	});

	test("is searched by its address alone", async () => {
		const { run } = await withFragment();

		const found = await runSearchCatalogs(run({ fragment: "MarkdownCatalog/@fragments/pvr", query: "клеммы" }));

		expect(found).toMatchObject({ ok: false });
	});

	test("is deleted while an article shows it and reports how many articles showed it", async () => {
		const { catalog, run } = await withFragment();
		const remove = jest.spyOn(catalog.customProviders.fragmentProvider, "remove").mockResolvedValue();

		const deleted = await runDeleteCatalogItem(run({ catalogName: "MarkdownCatalog", itemPath: "@fragments/pvr" }));

		expect(deleted).toMatchObject({
			ok: true,
			data: { itemPath: "@fragments/pvr", usage: { articles: 1, catalogs: 1 } },
		});
		expect(remove).toHaveBeenCalledWith("pvr", app.parser, app.parserContextFactory, expect.anything());
	});
});
