import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import FrontmatterError from "@core/FileStructue/Article/FrontmatterError";
import type { CatalogTreeDto } from "@core/FileStructue/backend/FileStructureBackend";
import { BACKENDS, type BackendKind, makeBackend } from "@core/FileStructue/backend/testBackends";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import FileStructure, { type CollisionMovement } from "@core/FileStructue/FileStructure";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import { resolve } from "path";

const path = (p: string) => new Path(p);

/** Fixtures are mutated by some tests, so each backend gets its own copy of every catalog root. */
const mount = (kind: BackendKind, fixture: string) =>
	MountFileProvider.fromDefault(new Path(resolve(__dirname, `${fixture}-${kind}`)));

const structure = (kind: BackendKind, fp: MountFileProvider, isReadOnly = false, knownWorkspacePaths: string[] = []) =>
	new FileStructure(fp, isReadOnly, knownWorkspacePaths, makeBackend(kind, fp, knownWorkspacePaths));

// Both backends are held to one suite: neither can change shape, ordering or parsing on its own.
describe.each(BACKENDS)("FileStructure (%s backend)", (kind) => {
	const fp = mount(kind, "catalogs");
	const fs = structure(kind, fp);

	beforeAll(async () => {
		await fp.write(path("_1/2/3/4/5/6/doc-root.yaml"), "");

		await fp.write(path("1/2/3/4/5/doc-root.yaml"), "");
		await fp.write(path("1/2/3/4/5/article.md"), "");

		await fp.write(path("3/catalog3/doc-root.yaml"), "");
		await fp.write(path("3/x/doc-root.yaml"), "");

		await fp.write(path("catalog1/doc-root.yaml"), "");
		await fp.write(path("catalog1/article2.md"), "");
		await fp.write(path("catalog1/1.article3.md"), "");
		await fp.write(path("catalog1/1. article4.md"), "");
		await fp.write(path("catalog1/test_article.md"), "");

		await fp.write(path("catalog1/category1/_index.md"), "");
		await fp.write(path("catalog1/category1/article1.md"), "");
		await fp.write(path("catalog1/category 1/_index.md"), "");
		await fp.write(path("catalog1/category 1/article 1.md"), "");

		await fp.write(path("catalog2/doc-root.yaml"), "");
	});

	afterAll(async () => {
		await fp.delete(Path.empty);
	});

	describe("находит", () => {
		test("каталоги (они есть)", async () => {
			const catalogs = await fs.getCatalogEntries();
			expect(catalogs).toHaveLength(5);
			const paths = catalogs.map((c) => c.getRootCategoryDirectoryPath().value);
			expect(paths).toEqual(["1/2/3/4/5", "3/catalog3", "_1", "catalog1", "catalog2"]);
		});

		test("каталоги (их нет)", async () => {
			const emptyFp = mount(kind, "catalogs/empty");
			const catalogs = await structure(kind, emptyFp).getCatalogEntries();
			expect(catalogs).toHaveLength(0);
		});

		test("статьи", async () => {
			const catalogs: Catalog[] = [];
			for (const entry of await fs.getCatalogEntries()) catalogs.push(await entry.load());

			const articles = catalogs
				.map((c) => c.getItems())
				.map((c) => c.map((a) => a.getFileName()))
				.map((c) => c.sort());

			expect(articles).toEqual([
				["article"],
				[],
				[],
				[
					"1. article4",
					"1.article3",
					"article 1",
					"article1",
					"article2",
					"category 1",
					"category1",
					"test_article",
				],
				[],
			]);
		});
	});

	describe("формирует правильные logicPath у", () => {
		test("разделов", async () => {
			const catalogs: Catalog[] = [];
			for (const entry of await fs.getCatalogEntries()) catalogs.push(await entry.load());

			const articles = catalogs
				.map((c) => c.getCategories())
				.map((c) => c.map((a) => a.logicPath))
				.map((c) => c.sort());

			expect(articles).toEqual([
				["1"],
				["3"],
				["_1"],
				["catalog1", "catalog1/category 1", "catalog1/category1"],
				["catalog2"],
			]);
		});

		test("статей", async () => {
			const catalogs: Catalog[] = [];
			for (const entry of await fs.getCatalogEntries()) catalogs.push(await entry.load());

			const articles = catalogs
				.map((c) => c.getItems())
				.map((c) => c.map((a) => a.logicPath))
				.map((c) => c.sort());

			expect(articles).toEqual([
				["1/article"],
				[],
				[],
				[
					"catalog1/1. article4",
					"catalog1/1.article3",
					"catalog1/article2",
					"catalog1/category 1",
					"catalog1/category 1/article 1",
					"catalog1/category1",
					"catalog1/category1/article1",
					"catalog1/test_article",
				],
				[],
			]);
		});
	});

	describe("создаёт", () => {
		test("каталог", async () => {
			await fs.createCatalog({ title: "test1", url: "test1" });
			const entries = await fs.getCatalogEntries();
			const entry = entries.find((x) => x.name === "test1");
			expect(entry).toBeDefined();
			const catalog = await entry.load();
			expect(catalog).toBeDefined();
			expect(await fp.exists(path("test1/.doc-root.yaml"))).toBeTruthy();
			expect(catalog.getItems()).toHaveLength(0);
		});

		test("статью", async () => {
			const catalog = await fs.getCatalogByPath(path("test1"));
			const article = await catalog.createArticle(null, "");
			expect(article.getFileName()).toEqual("untitled");
			expect(await fp.exists(path("test1/untitled.md"))).toBeTruthy();
		});

		test("категорию", async () => {
			const catalog = await fs.getCatalogByPath(path("test1"));
			await fs.createCategory(
				FileStructure.getCatalogPath(catalog).join(path("category/_index.md")),
				catalog.getRootCategory(),
				// biome-ignore lint/suspicious/noExplicitAny: createCategory only uses these fields, so it's ok
				{ props: {}, content: "content" } as any,
				catalog,
			);

			const actual = await fp.read(path("test1/category/_index.md"));
			expect(actual).not.toBeNull();
			expect(actual).toContain("content");
		});

		test("callback для фильтрации", async () => {
			const catalog = await fs.getCatalogByPath(path("test1"));
			expect(catalog.getItems([() => false])).toHaveLength(0);
		});
	});

	describe("читает", () => {
		test("категорию", async () => {
			const catalog = await fs.getCatalogByPath(path("test1"));
			const category = await fs.makeCategory(
				path("test1/category"),
				catalog.getRootCategory(),
				catalog,
				path("test1/category/_index.md"),
			);
			expect(category).toBeDefined();
			expect(category.type).toEqual(ItemType.category);
		});

		test("категорию вместе с её содержимым", async () => {
			const catalog = await fs.getCatalogByPath(path("catalog1"));
			const category = await fs.makeCategory(
				path("catalog1/category1"),
				catalog.getRootCategory(),
				catalog,
				path("catalog1/category1/_index.md"),
			);
			expect(category.items.map((i) => i.logicPath)).toEqual(["catalog1/category1/article1"]);
		});
	});

	describe("сохраняет", () => {
		test("не пишет в doc-root флаги, которые проставил скан", async () => {
			const entry = await fs.getCatalogEntryByPath(path("catalog1"), true, {
				isGitRepo: true,
				isBareRepo: false,
				hasGitmodules: false,
			});
			const catalog = await entry.load();
			await fs.saveCatalog(catalog);

			const raw = (await fp.read(path("catalog1/doc-root.yaml"))).toString();
			expect(raw).not.toContain("isGitRepo");
			expect(raw).not.toContain("isBareRepo");
			expect(raw).not.toContain("hasGitmodules");
		});

		test("каталог с изменёнными пропсами", async () => {
			const entry = await fs.getCatalogEntryByPath(path("catalog1"));
			const catalog = await entry.load();
			catalog.props.title = "test";
			await fs.saveCatalog(catalog);
			const entry2 = await fs.getCatalogEntryByPath(path("catalog1"));
			expect(entry2.props.title).toEqual("test");
		});
	});

	describe("обрабатывает ошибки", () => {
		test("чтения несуществующего каталога", async () => {
			const catalog = await fs.getCatalogEntryByPath(path("not-exists111"));
			expect(catalog).toBeUndefined();
		});

		test("getCatalogByPath на несуществующем пути падает, а не отдаёт пустой каталог", async () => {
			await expect(fs.getCatalogByPath(path("not-exists111"))).rejects.toThrow(/nothing at/);
		});

		test("getCatalogByPath с checkIsExists=false сканирует несуществующий путь", async () => {
			const catalog = await fs.getCatalogByPath(path("not-exists111"), false);
			expect(catalog.getItems()).toHaveLength(0);
		});
	});

	describe("определяет", () => {
		test("каталог ли это", () => {
			expect(FileStructure.isCatalog(path("test1/doc-root.yaml"))).toBeTruthy();
			expect(FileStructure.isCatalog(path("not-a-catalog"))).toBeFalsy();
			// Exact names only: the pattern this replaced also accepted these, which made `Workspace`
			// react to files the scan would then refuse to resolve as a doc-root.
			expect(FileStructure.isCatalog(path("test1/my-root.yaml"))).toBeFalsy();
			expect(FileStructure.isCatalog(path("test1/aroot.yml"))).toBeFalsy();
		});

		test("путь до каталога", async () => {
			const catalog = await fs.getCatalogByPath(path("catalog1"));
			expect(FileStructure.getCatalogPath(catalog).value).toEqual("catalog1");
		});

		test("имя каталога", async () => {
			const catalog = await fs.getCatalogEntryByPath(path("catalog1"));
			expect(catalog.name).toEqual("catalog1");
		});

		test("имя вложенного каталога", async () => {
			const catalog = await fs.getCatalogEntryByPath(path("3"));
			expect(catalog.name).toEqual("3");
		});

		test("basePath", async () => {
			const entry = await fs.getCatalogEntryByPath(path("3"));
			const catalog = await entry.load();
			expect(catalog.basePath.value).toEqual("3");
		});
	});

	describe("preserves frontmatter types", () => {
		const fpTypes = mount(kind, "catalogs-types");
		const fsTypes = structure(kind, fpTypes);

		beforeAll(async () => {
			await fpTypes.write(path("c/doc-root.yaml"), "");
			await fpTypes.write(
				path("c/article.md"),
				`---\norder: 3\ntitle: A\nweight: 0.5\nexternal: true\nhidden: false\nicon:\nslug: "42"\ntags:\n  - one\n  - 2\n---\nbody`,
			);
			await fpTypes.write(path("c/sub/_index.md"), `---\norder: 1\ntitle: Sub\n---\n`);
			await fpTypes.write(path("c/sub/a.md"), `---\norder: 0.5\ntitle: A\n---\n`);
		});

		afterAll(async () => {
			await fpTypes.delete(Path.empty);
		});

		test("integer order is a number", async () => {
			const catalog = await fsTypes.getCatalogByPath(path("c"));
			const article = catalog.findArticle("c/article", []);
			expect(typeof article.props.order).toBe("number");
			expect(article.props.order).toBe(3);
		});

		test("fractional order preserves float", async () => {
			const catalog = await fsTypes.getCatalogByPath(path("c"));
			const article = catalog.findArticle("c/article", []);
			expect((article.props as Record<string, unknown>).weight).toBe(0.5);
		});

		test("booleans stay booleans", async () => {
			const catalog = await fsTypes.getCatalogByPath(path("c"));
			const article = catalog.findArticle("c/article", []);
			expect(article.props.external).toBe(true);
			expect((article.props as Record<string, unknown>).hidden).toBe(false);
		});

		test("null stays null", async () => {
			const catalog = await fsTypes.getCatalogByPath(path("c"));
			const article = catalog.findArticle("c/article", []);
			expect((article.props as Record<string, unknown>).icon).toBeNull();
		});

		test("quoted numeric stays string", async () => {
			const catalog = await fsTypes.getCatalogByPath(path("c"));
			const article = catalog.findArticle("c/article", []);
			const props = article.props as Record<string, unknown>;
			expect(typeof props.slug).toBe("string");
			expect(props.slug).toBe("42");
		});

		test("category index frontmatter order parsed as number", async () => {
			const catalog = await fsTypes.getCatalogByPath(path("c"));
			const sub = catalog.getCategories().find((c) => c.logicPath === "c/sub");
			expect(sub).toBeDefined();
			expect(typeof sub.props.order).toBe("number");
			expect(sub.props.order).toBe(1);
		});
	});

	// gram-ax/gramax#879: a no-op interaction rewrote the article and swapped `order` with `title`.
	describe("keeps serialized frontmatter keys in their original position", () => {
		const fpOrder = mount(kind, "catalogs-order");
		const fsOrder = structure(kind, fpOrder);

		const frontmatterKeys = (raw: string) => {
			const keys: string[] = [];
			const lines = raw.split("\n");
			// skip the opening `---`, collect each top-level `key:` line until the closing `---`
			for (let i = 1; i < lines.length; i++) {
				if (lines[i] === "---") break;
				const m = lines[i].match(/^([a-zA-Z_][\w-]*):/);
				if (m) keys.push(m[1]);
			}
			return keys;
		};

		beforeAll(async () => {
			await fpOrder.write(path("c/doc-root.yaml"), "");
			// article created without an `order` key yet (fresh article before it is placed in nav)
			await fpOrder.write(path("c/a.md"), `---\ntitle: My Title\ndescription: Desc\n---\nbody`);
			// `order` deliberately above `title` — the pair that swapped in the issue
			await fpOrder.write(path("c/b.md"), `---\norder: 2\ntitle: B\ndescription: Desc\n---\nbody`);
			// keys the author put in their own order — a save must leave them alone
			await fpOrder.write(path("c/authored.md"), `---\ntags:\n  - x\ntitle: T\nslug: s\n---\nbody`);
		});

		afterAll(async () => {
			await fpOrder.delete(Path.empty);
		});

		test("scan reports frontmatter keys in file order", async () => {
			const tree = await fsOrder.backend.scanCatalog(path("c"));
			const article = tree.children.find((c) => c.kind === "article" && c.relPath === "b.md");
			expect(Object.keys(article.frontMatter)).toEqual(["order", "title", "description"]);
		});

		test("serialize() emits keys in the order they were given", () => {
			const raw = fsOrder.serialize({
				props: { order: 5, tags: ["x"], title: "T", description: "D" } as never,
				content: "body",
			});
			expect(frontmatterKeys(raw)).toEqual(["order", "tags", "title", "description"]);
		});

		test("saving an untouched article moves nothing", async () => {
			const catalog = await fsOrder.getCatalogByPath(path("c"));
			const article = catalog.findArticle("c/authored", []);
			await article.save();
			const raw = (await fpOrder.read(article.ref.path)).toString();
			expect(frontmatterKeys(raw)).toEqual(["tags", "title", "slug"]);
		});

		test("serialize() keeps a falsy order and a falsy orderAsc", () => {
			// `order: 0` is the first position in the list and `orderAsc: false` is a reversed one.
			// Dropping them as empty moved the article to the end and turned the section around.
			const raw = fsOrder.serialize({
				props: { title: "T", order: 0, orderAsc: false } as never,
				content: "body",
			});
			expect(frontmatterKeys(raw)).toEqual(["title", "order", "orderAsc"]);
			expect(raw).toContain("order: 0");
			expect(raw).toContain("orderAsc: false");
		});

		test("rewriting an article leaves order above title where the file put it", async () => {
			const catalog = await fsOrder.getCatalogByPath(path("c"));
			const article = catalog.findArticle("c/b", []);
			await article.setOrder(7);
			const raw = (await fpOrder.read(article.ref.path)).toString();
			expect(article.props.order).toBe(7);
			expect(frontmatterKeys(raw)).toEqual(["order", "title", "description"]);
		});

		test("setOrder seats a brand-new order after title and description", async () => {
			const catalog = await fsOrder.getCatalogByPath(path("c"));
			const article = catalog.findArticle("c/a", []);
			// `order` is brand new here, and JS would append it under the author's own keys.
			await article.setOrder(5);
			const raw = (await fpOrder.read(article.ref.path)).toString();
			expect(article.props.order).toBe(5);
			expect(frontmatterKeys(raw)).toEqual(["title", "description", "order"]);
		});

		test("setOrder seats order above the keys the author wrote", async () => {
			const catalog = await fsOrder.getCatalogByPath(path("c"));
			const article = catalog.findArticle("c/authored", []);
			await article.setOrder(7);
			const raw = (await fpOrder.read(article.ref.path)).toString();
			expect(frontmatterKeys(raw)).toEqual(["tags", "title", "order", "slug"]);
		});

		test("serialize() preserves an explicit order: 0 (top position)", () => {
			// `order: 0` is a legitimate value — an item placed at the very top. It comes from
			// authored or imported frontmatter, not from the UI: `rawOrderAfter` halves and
			// rounds to one digit (Item/ItemOrderUtils.ts:40,48), so moving to the top goes
			// 1 -> 0.5 -> 0.3 -> 0.2 -> 0.1 and stops there, while a Notion import writes
			// `order: pageTree.indexOf(page)` (extensions/notion/logic/NotionStorage.ts:112) — zero for the first page.
			// A falsy-value filter strips the key on every save, silently losing the position.
			const raw = fsOrder.serialize({
				props: { title: "T", order: 0 } as never,
				content: "body",
			});
			expect(frontmatterKeys(raw)).toContain("order");
			expect(fsOrder.parseMarkdown(raw).props.order).toBe(0);
		});

		test("serialize() preserves an explicit orderAsc: false", () => {
			// `orderAsc` is read as `this._props.orderAsc ?? true`, so `false` is the only way
			// to ask for a descending category — a falsy filter would flip it back on save.
			const raw = fsOrder.serialize({
				props: { title: "T", orderAsc: false } as never,
				content: "body",
			});
			expect(frontmatterKeys(raw)).toContain("orderAsc");
			// orderAsc lives on CategoryProps; parseMarkdown types its props as an article.
			expect((fsOrder.parseMarkdown(raw).props as { orderAsc?: boolean }).orderAsc).toBe(false);
		});

		test("serialize() still drops props that carry nothing", () => {
			const raw = fsOrder.serialize({
				props: { title: "T", description: "", order: undefined, tags: null } as never,
				content: "body",
			});
			expect(frontmatterKeys(raw)).toEqual(["title"]);
		});
	});

	describe("an article's body keeps its place in the file across a save", () => {
		const fpBody = mount(kind, "catalogs-bodyline");
		const fsBody = structure(kind, fpBody);

		beforeAll(async () => {
			await fpBody.write(path("c/doc-root.yaml"), "");
			// No frontmatter: the first save writes properties above the body and nothing re-reads the file.
			await fpBody.write(path("c/a.md"), "тело\n");
		});

		afterAll(async () => {
			await fpBody.delete(Path.empty);
		});

		test("an article built from a file already read keeps that file's offset", async () => {
			// A move builds the article with content in hand, so the lazy read never runs.
			const catalog = await fsBody.getCatalogByPath(path("c"));
			await fpBody.write(path("c/moved.md"), "---\ntitle: T\norder: 1\n---\n\nтело\n");

			const article = await fsBody.createArticle(path("c/moved.md"), catalog.getRootCategory(), null, catalog);

			expect(article.bodyStartLine).toBe(6);
		});

		test("a save that writes properties moves where the body begins", async () => {
			const catalog = await fsBody.getCatalogByPath(path("c"));
			const article = catalog.findArticle("c/a", []);
			await article.getContent();
			expect(article.bodyStartLine).toBe(1);

			await article.save();

			const raw = (await fpBody.read(article.ref.path)).toString();
			// Whatever the properties serialized to, the answer has to be the line the body is on now.
			expect(article.bodyStartLine).toBe(raw.split("\n").indexOf("тело") + 1);
			expect(article.bodyStartLine).toBeGreaterThan(1);
		});
	});

	describe("writes a prop whose value is false or zero", () => {
		const fpFalsy = mount(kind, "catalogs-falsy");
		const fsFalsy = structure(kind, fpFalsy);

		beforeAll(async () => {
			await fpFalsy.write(path("c/doc-root.yaml"), "");
		});

		afterAll(async () => {
			await fpFalsy.delete(Path.empty);
		});

		test("serialize keeps false and zero", () => {
			const raw = fsFalsy.serialize({ props: { title: "T", expanded: false, order: 0 } as never, content: "b" });
			expect(raw).toContain("expanded: false");
			expect(raw).toContain("order: 0");
		});

		test("serialize drops undefined, null and the empty string", () => {
			const props = { title: "T", description: "", order: undefined, tags: null } as never;
			const raw = fsFalsy.serialize({ props, content: "b" });
			expect(raw).not.toContain("description");
			expect(raw).not.toContain("order");
			expect(raw).not.toContain("tags");
		});

		test("saveArticle writes expanded: false into the frontmatter", async () => {
			await fsFalsy.saveArticle(path("c/a.md"), "body", { title: "A", expanded: false } as never);
			expect((await fpFalsy.read(path("c/a.md"))).toString()).toContain("expanded: false");
		});

		test("saveCatalog writes orderAsc: false into doc-root", async () => {
			const catalog = await fsFalsy.getCatalogByPath(path("c"));
			Object.assign(catalog.props, { orderAsc: false });
			await fsFalsy.saveCatalog(catalog);
			expect((await fpFalsy.read(path("c/doc-root.yaml"))).toString()).toContain("orderAsc: false");
		});
	});

	describe("ends a saved article with exactly one line break", () => {
		const fpEnd = mount(kind, "catalogs-final-line-break");
		const fsEnd = structure(kind, fpEnd);

		beforeAll(async () => {
			await fpEnd.write(path("c/doc-root.yaml"), "");
		});

		afterAll(async () => {
			await fpEnd.delete(Path.empty);
		});

		test("the body is followed by one line break", async () => {
			await fsEnd.saveArticle(path("c/a.md"), "Текст", { title: "A" } as never);
			expect((await fpEnd.read(path("c/a.md"))).toString()).toBe("---\ntitle: A\n---\n\nТекст\n");
		});

		test("an article without a body ends right after its frontmatter", async () => {
			await fsEnd.saveArticle(path("c/b.md"), "", { title: "B" } as never);
			expect((await fpEnd.read(path("c/b.md"))).toString()).toBe("---\ntitle: B\n---\n");
		});
	});

	describe("heals article/category name collisions", () => {
		const fpc = mount(kind, "catalogs-collision");
		const fsc = structure(kind, fpc);

		beforeAll(async () => {
			// fold case: the section index carries frontmatter but no body of its own. Here the index
			// has a title and no description, so the article's description must fill that gap while
			// the section's title wins.
			await fpc.write(path("hc1/doc-root.yaml"), "");
			await fpc.write(
				path("hc1/foo.md"),
				"---\ntitle: Foo Article\ndescription: Article desc\n---\n\narticle body",
			);
			await fpc.write(path("hc1/foo/_index.md"), "---\ntitle: Foo Category\norder: 1\n---\n\n   \n");
			await fpc.write(path("hc1/foo/child.md"), "child body");

			// Properties that never parsed, colliding with an empty section index.
			await fpc.write(path("hc5/doc-root.yaml"), "");
			await fpc.write(path("hc5/foo.md"), "---\ntitle: Foo: broken\norder: 3\n---\n\narticle body");
			await fpc.write(path("hc5/foo/_index.md"), "---\ntitle: Foo Category\n---\n");
			await fpc.write(path("hc5/foo/child.md"), "child body");

			// rename case: both sides have real content
			await fpc.write(path("hc2/doc-root.yaml"), "");
			await fpc.write(path("hc2/foo.md"), "---\ntitle: A\n---\n\nbody A");
			await fpc.write(path("hc2/foo/_index.md"), "---\ntitle: B\n---\n\nbody B");

			// guard: read-only file structure
			await fpc.write(path("hc3/doc-root.yaml"), "");
			await fpc.write(path("hc3/foo.md"), "body A");
			await fpc.write(path("hc3/foo/_index.md"), "body B");

			// guard: git-tree provider
			await fpc.write(path("hc4/doc-root.yaml"), "");
			await fpc.write(path("hc4/foo.md"), "body A");
			await fpc.write(path("hc4/foo/_index.md"), "body B");
		});

		afterAll(async () => {
			await fpc.delete(Path.empty);
		});

		test("does not fold an article whose properties could not be read", async () => {
			await fsc.getCatalogByPath(path("hc5"));

			// Renaming resolved the collision, so the file kept everything it had.
			expect(await fpc.exists(path("hc5/foo.md"))).toBe(false);
			const renamed = await fpc.read(path("hc5/foo-2.md"));
			expect(renamed).toContain("title: Foo: broken");
			expect(renamed).toContain("order: 3");
			expect(renamed).toContain("article body");
			expect(await fpc.read(path("hc5/foo/_index.md"))).not.toContain("article body");
		});

		test("folds article into category when index has no own content", async () => {
			const catalog = await fsc.getCatalogByPath(path("hc1"));

			expect(await fpc.exists(path("hc1/foo.md"))).toBe(false);
			const index = await fpc.read(path("hc1/foo/_index.md"));
			expect(index).toContain("article body");
			// section's own frontmatter survives the fold; article props only fill gaps
			expect(index).toContain("Foo Category");
			expect(index).toContain("order: 1");

			const category = catalog.getCategories().find((c) => c.logicPath === "hc1/foo");
			expect(category).toBeDefined();
			expect(category.props.title).toBe("Foo Category");
			expect(category.props.description).toBe("Article desc");
			expect(category.props.order).toBe(1);

			expect(catalog.findArticle("hc1/foo/child", [])).toBeDefined();

			const rootItems = catalog.getRootCategory().items.map((i) => i.logicPath);
			expect(rootItems.filter((l) => l === "hc1/foo")).toHaveLength(1);
		});

		test("renames article to a unique name when both sides have content", async () => {
			// `FSCollisionHealEvents` repoints incoming links off this payload, best-effort — a
			// regression in it shows up as quietly broken links, not as a failure, so assert it here.
			const movements: CollisionMovement[] = [];
			fsc.events.on("catalog-collision-healed", (args) => void movements.push(...args.movements));

			const catalog = await fsc.getCatalogByPath(path("hc2"));

			expect(movements).toHaveLength(1);
			expect(movements[0].oldPath.value).toBe("hc2/foo.md");
			expect(movements[0].newPath.value).toBe("hc2/foo-2.md");

			expect(await fpc.exists(path("hc2/foo.md"))).toBe(false);
			expect(await fpc.exists(path("hc2/foo-2.md"))).toBe(true);
			expect(await fpc.read(path("hc2/foo-2.md"))).toContain("body A");
			expect(await fpc.read(path("hc2/foo/_index.md"))).toContain("body B");

			const logicPaths = catalog
				.getItems()
				.map((i) => i.logicPath)
				.sort();
			expect(logicPaths).toEqual(["hc2/foo", "hc2/foo-2"]);
		});

		test("does not mutate a read-only catalog", async () => {
			const catalog = await structure(kind, fpc, true).getCatalogByPath(path("hc3"));

			expect(await fpc.exists(path("hc3/foo.md"))).toBe(true);
			expect(await fpc.exists(path("hc3/foo/_index.md"))).toBe(true);

			const logicPaths = catalog.getItems().map((i) => i.logicPath);
			expect(logicPaths.filter((l) => l === "hc3/foo")).toHaveLength(2);
		});

		test("does not mutate when the file provider is a git-tree provider", async () => {
			const fpGit = mount(kind, "catalogs-collision");
			const provider = fpGit.default();
			// Only the provider *kind* is faked — that is what the healing guard keys off. The scan
			// still reads the real directory, so it needs the scope a git provider would hand it.
			Object.defineProperty(provider, "kind", { get: () => "git" });
			Object.defineProperty(provider, "getNativeScope", {
				value: (p: Path) => ({ scope: { kind: "disk", root: provider.rootPath.value }, scopedPath: p.value }),
			});

			const catalog = await structure(kind, fpGit).getCatalogByPath(path("hc4"));

			expect(await fpc.exists(path("hc4/foo.md"))).toBe(true);
			expect(await fpc.exists(path("hc4/foo/_index.md"))).toBe(true);

			const logicPaths = catalog.getItems().map((i) => i.logicPath);
			expect(logicPaths.filter((l) => l === "hc4/foo")).toHaveLength(2);
		});
	});

	describe("filters nested workspaces", () => {
		const fpNested = mount(kind, "catalogs-nested-ws");

		beforeAll(async () => {
			await fpNested.write(path("catalog-ok/doc-root.yaml"), "");
			await fpNested.write(path("nested-ws-direct/workspace.yaml"), "");
			await fpNested.write(path("projects/readme.md"), "");
		});

		afterAll(async () => {
			await fpNested.delete(Path.empty);
		});

		test("excludes dir with workspace.yaml (direct nesting)", async () => {
			const entries = await structure(kind, fpNested).getCatalogEntries();
			const names = entries.map((e) => e.name);
			expect(names).not.toContain("nested-ws-direct");
			expect(names).toContain("catalog-ok");
		});

		test("excludes dir containing a registered workspace (indirect nesting)", async () => {
			const knownWsPath = resolve(fpNested.rootPath.value, "projects", "workspace-b");
			const entries = await structure(kind, fpNested, false, [knownWsPath]).getCatalogEntries();
			const names = entries.map((e) => e.name);
			expect(names).not.toContain("projects");
			expect(names).toContain("catalog-ok");
		});
	});

	describe("reads a file whose frontmatter is not valid YAML", () => {
		const fpBad = mount(kind, "catalogs-bad-frontmatter");
		const fsBad = structure(kind, fpBad);
		// an unquoted `: ` inside the title: js-yaml reads it as a nested mapping and gives up
		const raw = "---\ntitle: Расширение комментариев: области и формат\norder: 37\n---\n\narticle body\n";
		const whole = '---\ntitle: "Целая статья"\norder: 1\n---\n\narticle body\n';

		beforeAll(async () => {
			await fpBad.write(path("c/doc-root.yaml"), "");
			await fpBad.write(path("c/broken.md"), raw);
			await fpBad.write(path("c/native.md"), raw);
			await fpBad.write(path("c/repair.md"), raw);
			// Readable properties: this one is about the body being unreadable, nothing else.
			await fpBad.write(path("c/unreadable.md"), whole);
			// a section, not an article: the same unquoted colon in its own `_index.md`
			await fpBad.write(path("c/section/_index.md"), "---\ntitle: Раздел: и двоеточие\n---\n\nsection body\n");
			await fpBad.write(path("c/section/child.md"), "child body\n");
		});

		afterAll(async () => {
			await fpBad.delete(Path.empty);
		});

		test("the body outlives the frontmatter it could not read", () => {
			expect(fsBad.parseMarkdown(raw).content).toBe("article body");
		});

		test("the failure reaches the caller instead of passing for empty props", () => {
			const parsed = fsBad.parseMarkdown(raw);
			expect(parsed.error).toBeDefined();
			expect(parsed.props).toEqual({});
		});

		test("quoting the value makes the same frontmatter readable", () => {
			const quoted = '---\ntitle: "Расширение комментариев: области и формат"\norder: 37\n---\n\narticle body\n';
			const parsed = fsBad.parseMarkdown(quoted);
			expect(parsed.error).toBeUndefined();
			expect(parsed.props.title).toBe("Расширение комментариев: области и формат");
			expect(parsed.props.order).toBe(37);
			expect(parsed.content).toBe("article body");
		});

		test("the article is marked broken, which turns its page read-only", async () => {
			const catalog = await fsBad.getCatalogByPath(path("c"));
			expect(catalog.findArticle("c/broken", []).error?.type).toBe("frontmatter");
		});

		test("a parse error from the native scan marks the article the same way", async () => {
			const entry = await fsBad.getCatalogEntryByPath(path("c"));
			const tree: CatalogTreeDto = {
				docrootRel: "doc-root.yaml",
				catalogProps: {},
				children: [
					{
						kind: "article",
						relPath: "native.md",
						frontMatter: {},
						parseError: "mapping values are not allowed in this context",
					},
				],
			};

			// biome-ignore lint/complexity/useLiteralKeys: bracket access bypasses TS private visibility on purpose
			const catalog: Catalog = await fsBad["_hydrateCatalogFromTree"](entry, tree);
			expect(catalog.findArticle("c/native", []).error?.type).toBe("frontmatter");
		});

		test("saving the article leaves the file exactly as it was", async () => {
			const catalog = await fsBad.getCatalogByPath(path("c"));
			const article = catalog.findArticle("c/broken", []);
			await article.save();
			expect(await fpBad.read(path("c/broken.md"))).toBe(raw);
		});

		test("an edit of its own body is refused aloud, and the file stays as it was", async () => {
			const catalog = await fsBad.getCatalogByPath(path("c"));
			const article = catalog.findArticle("c/broken", []);

			await expect(article.editContent("edited body")).rejects.toBeInstanceOf(FrontmatterError);
			expect(await fpBad.read(path("c/broken.md"))).toBe(raw);
		});

		test("a raw edit that leaves the frontmatter unreadable is refused aloud, with the line", async () => {
			const catalog = await fsBad.getCatalogByPath(path("c"));
			const article = catalog.findArticle("c/broken", []);

			const refusal = article.rawUpdateContent(`${raw}\nmore body\n`);
			await expect(refusal).rejects.toBeInstanceOf(FrontmatterError);
			await expect(refusal).rejects.toMatchObject({ props: { position: { line: 2 } } });
			expect(await fpBad.read(path("c/broken.md"))).toBe(raw);
		});

		test("a section whose own properties are unreadable is marked like an article", async () => {
			const catalog = await fsBad.getCatalogByPath(path("c"));
			const section = catalog.getCategories().find((c) => c.logicPath === "c/section");

			expect(section).toBeDefined();
			expect(section.error).toMatchObject({ type: "frontmatter", message: expect.stringContaining("mapping") });
		});

		test("a catalog whose own file cannot be read keeps its settings", async () => {
			const broken = "language: ru\ntitle: [unclosed\n";
			await fpBad.write(path("cbroken/.doc-root.yaml"), broken);
			await fpBad.write(path("cbroken/a.md"), "---\ntitle: A\n---\n\nbody\n");

			const fresh = structure(kind, fpBad);
			const catalog = await fresh.getCatalogByPath(path("cbroken"));

			// Saving the catalog writes its props into that same file.
			await fresh.saveCatalog(catalog);

			expect(await fpBad.read(path("cbroken/.doc-root.yaml"))).toBe(broken);
		});

		test("a frontmatter language Gramax has no reader for is reported, not thrown", () => {
			const parsed = fsBad.parseMarkdown("---toml\ntitle = 1\n---\n\nbody\n");
			expect(parsed.error?.message).toContain("toml");
			expect(parsed.props).toEqual({});
		});

		test("an article in a frontmatter language Gramax cannot read does not stop the catalog", async () => {
			await fpBad.write(path("ctoml/doc-root.yaml"), "");
			await fpBad.write(path("ctoml/fine.md"), "---\ntitle: Fine\n---\n\nbody\n");
			await fpBad.write(path("ctoml/toml.md"), "---toml\ntitle = 1\n---\n\nbody\n");
			// Same name as a section: healing the collision reads the article before anything else does.
			await fpBad.write(path("ctoml/toml/_index.md"), "");

			const catalog = await structure(kind, fpBad).getCatalogByPath(path("ctoml"));

			expect(catalog.findArticle("ctoml/fine", [])).toBeDefined();
		});

		test("a settings save over a catalog file that cannot be read is refused aloud", async () => {
			const broken = "language: ru\ntitle: [unclosed\n";
			await fpBad.write(path("crefuse/.doc-root.yaml"), broken);
			await fpBad.write(path("crefuse/a.md"), "---\ntitle: A\n---\n\nbody\n");
			const catalog = await structure(kind, fpBad).getCatalogByPath(path("crefuse"));
			const titleBefore = catalog.props.title;

			const error = await catalog.updateProps({ ...catalog.props, title: "Renamed" }, undefined).catch((e) => e);

			expect(error?.props?.errorCode).toBe("catalog-props-unreadable");
			// Refused before anything changed: what the page shows is still what the file holds.
			expect(catalog.props.title).toBe(titleBefore);
			expect(await fpBad.read(path("crefuse/.doc-root.yaml"))).toBe(broken);
		});

		test("a catalog file holding a list is not written over either", async () => {
			const list = "- ru\n- en\n";
			await fpBad.write(path("clist/.doc-root.yaml"), list);
			await fpBad.write(path("clist/a.md"), "---\ntitle: A\n---\n\nbody\n");

			const fresh = structure(kind, fpBad);
			const catalog = await fresh.getCatalogByPath(path("clist"));
			await fresh.saveCatalog(catalog);

			expect(await fpBad.read(path("clist/.doc-root.yaml"))).toBe(list);
		});

		test("a file that cannot be read is not written over", async () => {
			// A freshly scanned article holds no body yet — the state a save over a neighbour finds it in.
			const fresh = structure(kind, fpBad);
			const article = (await fresh.getCatalogByPath(path("c"))).findArticle("c/unreadable", []);

			const read = jest.spyOn(fpBad, "read").mockRejectedValue(new Error("EACCES"));
			try {
				await article.save();
			} finally {
				read.mockRestore();
			}

			expect(await fpBad.read(path("c/unreadable.md"))).toBe(whole);
		});

		test("a file broken after the scan is not written over", async () => {
			// The scan read this file when it was still valid, so nothing marks it; the break arrives
			// later — a pull, an editor outside Gramax — and the save comes from a neighbour.
			await fpBad.write(path("c/broke-later.md"), whole);
			const fresh = structure(kind, fpBad);
			const article = (await fresh.getCatalogByPath(path("c"))).findArticle("c/broke-later", []);
			expect(article.error).toBeUndefined();

			await fpBad.write(path("c/broke-later.md"), raw);
			await article.save();

			expect(await fpBad.read(path("c/broke-later.md"))).toBe(raw);
			expect(article.error?.type).toBe("frontmatter");
		});

		test("a raw edit that makes the frontmatter readable reaches the file", async () => {
			const catalog = await fsBad.getCatalogByPath(path("c"));
			const article = catalog.findArticle("c/repair", []);
			expect(article.error?.type).toBe("frontmatter");

			await article.rawUpdateContent(
				'---\ntitle: "Расширение комментариев: области и формат"\norder: 37\n---\n\narticle body\n',
			);

			expect(article.error).toBeUndefined();
			const onDisk = fsBad.parseMarkdown(await fpBad.read(path("c/repair.md")));
			expect(onDisk.error).toBeUndefined();
			expect(onDisk.props.title).toBe("Расширение комментариев: области и формат");
			expect(onDisk.props.order).toBe(37);
			expect(onDisk.content).toBe("article body");
		});
	});
});
