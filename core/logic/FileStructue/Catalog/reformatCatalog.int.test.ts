import getApp from "@app/node/app";
import TestContext from "@app/test/TestContext";
import Path from "@core/FileProvider/Path/Path";
import { reformatCatalog } from "@core/FileStructue/Catalog/reformatCatalog";

const CATALOG = "ReformatTestCatalog";

/**
 * A list in the layout that came before the standard -- marker, two spaces, three-space continuation
 * -- and the same list as the standard writes it. Nothing here depends on the syntax of the catalog:
 * the point of the epic is the layout, and a service article never learns its catalog's syntax
 * anyway, since `getProp` walks the article's own ancestors and a fragment has none.
 */
const LOOSE = ["-  Первый пункт", "   продолжение пункта", "-  Второй пункт"].join("\n");
const STANDARD = ["- Первый пункт", "  продолжение пункта", "- Второй пункт"].join("\n");

const article = (title: string, body: string) => ["---", `title: ${title}`, "---", "", body, ""].join("\n");

/** A table holding a paragraph where the schema wants rows -- the parser gives up on the article. */
const BROKEN = article("Broken", ["<table>", "", "Просто абзац", "", "</table>"].join("\n"));

const FILES: Record<string, string> = {
	".doc-root.yaml": ["title: Reformat", "syntax: XML", "supportedLanguages: []", ""].join("\n"),
	"section/_index.md": article("Раздел", LOOSE),
	"section/inner.md": article("Статья раздела", LOOSE),
	"loose.md": article("Не по стандарту", LOOSE),
	"standard.md": article("Уже по стандарту", STANDARD),
	"broken.md": BROKEN,
	".gramax/fragments/f.md": article("Фрагмент", LOOSE),
	".gramax/inbox/i.md": article("Входящее", LOOSE),
	".gramax/templates/t.md": article("Шаблон", LOOSE),
	".gramax/prompt/p.md": article("Промпт", LOOSE),
	".gramax/agent/skills/s.md": article("Навык", LOOSE),
};

const provider = async () => (await getApp()).wm.current().getFileProvider();

const read = async (path: string) => (await provider()).read(new Path(`${CATALOG}/${path}`));

const drop = async () => {
	const fp = await provider();
	if (await fp.exists(new Path(CATALOG))) await fp.delete(new Path(CATALOG));
};

const seed = async () => {
	const fp = await provider();
	for (const [path, content] of Object.entries(FILES)) await fp.write(new Path(`${CATALOG}/${path}`), content);
	await (await getApp()).wm.current().reconcileCatalogFromDisk(CATALOG);
};

const run = async (options?: { dryRun?: boolean }) => {
	const app = await getApp();
	const ctx = new TestContext();
	const catalog = await app.wm.current().getCatalog(CATALOG, ctx);

	return reformatCatalog(
		catalog,
		{
			parser: app.parser,
			formatter: app.formatter,
			parserContextFactory: app.parserContextFactory,
			sitePresenter: app.sitePresenterFactory.fromContext(ctx),
		},
		ctx,
		options,
	);
};

describe("Reformatting a catalog", () => {
	beforeEach(async () => {
		await drop();
		await seed();
	});

	afterAll(drop);

	test("every kind of service article is brought to the standard, not only the tree", async () => {
		const result = await run();

		expect(result.byProvider.fragment.written).toBe(1);
		expect(result.byProvider.inbox.written).toBe(1);
		expect(result.byProvider.template.written).toBe(1);
		expect(result.byProvider.prompt.written).toBe(1);
		expect(result.byProvider.agentSkill.written).toBe(1);

		expect(await read(".gramax/fragments/f.md")).toContain(STANDARD);
		expect(await read(".gramax/agent/skills/s.md")).toContain(STANDARD);
	});

	test("articles of the tree are brought to the standard too, categories included", async () => {
		await run();

		expect(await read("loose.md")).toContain(STANDARD);
		expect(await read("section/_index.md")).toContain(STANDARD);
		expect(await read("section/inner.md")).toContain(STANDARD);
	});

	test("a second run finds nothing left to write", async () => {
		expect((await run()).written).toBeGreaterThan(0);
		expect((await run()).written).toBe(0);
	});

	test("a file already in the standard is left byte for byte as it was", async () => {
		const before = await read("standard.md");
		await run();

		expect(await read("standard.md")).toEqual(before);
	});

	test("a file standard but for the line break it has to end with gets the line break", async () => {
		const fp = await provider();
		await fp.write(new Path(`${CATALOG}/no-eol.md`), article("Без перевода строки", STANDARD).trimEnd());
		await (await getApp()).wm.current().reconcileCatalogFromDisk(CATALOG);

		const result = await run();

		expect(result.changed.map(({ path }) => path)).toContain("no-eol.md");
		expect(await read("no-eol.md")).toEqual(article("Без перевода строки", STANDARD));
	});

	test("an empty file is left empty, not given frontmatter", async () => {
		const fp = await provider();
		await fp.write(new Path(`${CATALOG}/empty.md`), "");
		await (await getApp()).wm.current().reconcileCatalogFromDisk(CATALOG);

		await run();

		expect(await read("empty.md")).toEqual("");
	});

	test("an article that does not parse is named and left alone", async () => {
		const before = await read("broken.md");
		const result = await run();

		expect(result.skipped).toHaveLength(1);
		expect(result.skipped[0].path).toContain("broken");
		expect(result.skipped[0].title).toBe("Broken");
		expect(await read("broken.md")).toEqual(before);
	});

	test("the dry run writes nothing and counts what a real run would write", async () => {
		const before = await read("loose.md");
		const dry = await run({ dryRun: true });

		expect(dry.written).toBeGreaterThan(0);
		expect(await read("loose.md")).toEqual(before);

		expect((await run()).written).toBe(dry.written);
	});

	test("a changed article carries the trail of categories it lies in", async () => {
		const result = await run();
		const inner = result.changed.find((article) => article.path === "section/inner.md");

		expect(inner.title).toBe("Статья раздела");
		expect(inner.breadcrumb.map((crumb) => crumb.title)).toEqual(["Раздел"]);
		expect(inner.pathname).toBeTruthy();
	});

	test("a service article has no trail and no page to open", async () => {
		const result = await run();
		const fragment = result.changed.find((article) => article.path.includes("fragments"));

		expect(fragment.breadcrumb).toEqual([]);
		expect(fragment.pathname).toBe("");
	});

	test("read counts every file, written only those that changed", async () => {
		const result = await run();

		// Ten articles read: five of the tree -- the `_index.md` of the nested category among them --
		// and one of each provider. The root of the catalog is not one of them: that is
		// `.doc-root.yaml`. Written: everything but the one already standard and the one that does
		// not parse.
		expect(result.read).toBe(10);
		expect(result.written).toBe(8);
	});

	test("a comment in the source survives the reformatting", async () => {
		const fp = await provider();
		const body = `${LOOSE}\n\n<!-- дописать про лимиты -->`;
		await fp.write(new Path(`${CATALOG}/commented.md`), article("С комментарием", body));
		await (await getApp()).wm.current().reconcileCatalogFromDisk(CATALOG);

		await run();

		const content = await read("commented.md");
		expect(content).toContain(STANDARD);
		expect(content).toContain("<!-- дописать про лимиты -->");
	});

	test("a block comment written before the standard is brought to the container form", async () => {
		const fp = await provider();
		const before = '<comment id="w0Lzk">\n\n<note type="info">\n  фываф\n</note>\n\n</comment>';
		const after = '<comment id="w0Lzk">\n  <note type="info">\n    фываф\n  </note>\n</comment>';
		await fp.write(new Path(`${CATALOG}/block-comment.md`), article("Комментарий к блоку", before));
		await (await getApp()).wm.current().reconcileCatalogFromDisk(CATALOG);

		await run();

		expect(await read("block-comment.md")).toContain(after);
	});
});
