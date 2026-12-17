import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { CommandTree } from "@app/commands";
import createArticle from "@app/commands/article/create";
import setContent from "@app/commands/article/features/setContent";
import moveArticle from "@app/commands/article/move";
import updateProperty from "@app/commands/article/property/update";
import updateContent from "@app/commands/article/updateContent";
import updateNavigation from "@app/commands/catalog/updateNavigation";
import setPermission from "@app/commands/item/setPermission";
import updateItemProps from "@app/commands/item/updateProps";
import getApp from "@app/node/app";
import getCommands from "@app/node/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import { ArticleSaveMode } from "@core/FileStructue/Article/ArticleSaveMode";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import {
	assertCanAddTo,
	assertCanMoveItem,
	type CatalogBehavior,
	isReadOnlyItem,
} from "@core/FileStructue/Catalog/CatalogBehavior";
import type { Category } from "@core/FileStructue/Category/Category";
import type { Item } from "@core/FileStructue/Item/Item";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import type { ToolExecutionContext } from "@ext/agent/mcp/tool";
import { runCreateCatalogItem } from "@ext/agent/mcp/tools/createCatalogItem";
import { runMoveCatalogItem } from "@ext/agent/mcp/tools/moveCatalogItem";
import { runWriteCatalogItem } from "@ext/agent/mcp/tools/writeCatalogItem";
import UiLanguage, { ContentLanguage } from "@ext/localization/core/model/Language";
import t, { getCurrentLanguage } from "@ext/localization/locale/translate";
import DragTreeTransformer from "@ext/navigation/catalog/drag/logic/DragTreeTransformer";
import Navigation from "@ext/navigation/catalog/main/logic/Navigation";
import type { CategoryLink } from "@ext/navigation/NavigationLinks";
import CatalogProperty from "@ext/properties/logic/catalogProperty";
import Permission from "@ext/security/logic/Permission/Permission";
import User from "@ext/security/logic/User/User";
import { cachedSettingsStore } from "@ext/settings/logic/cachedSettingsStore";
import type { Workspace } from "@ext/workspace/Workspace";

const FOLDER = new Path(".workspace/kit");
const NAME = "shared-kit";
const INTL = { path: new Path(".workspace/intl"), name: "intl-kit" };
const LOOSE = { path: new Path(".workspace/loose"), name: "loose-kit" };
const NOROOT = { path: new Path(".workspace/noroot"), name: "noroot-kit" };
const MULTI_DROPS = ["end", "between", "orders", "same", "narrow", "twins", "into", "open", "links", "mixed"] as const;
const multi = (drop: (typeof MULTI_DROPS)[number]) => ({
	path: new Path(`.workspace/multi-${drop}`),
	name: `multi-${drop}`,
});

jest.mock("@core-ui/utils/isEditorInstance", () => ({ isEditorInstance: () => true }));

let fileNames = 0;
const behavior: CatalogBehavior = {
	readOnlyTopCategories: true,
	noRootArticles: true,
	lockedArticleUrl: true,
	newArticleFileName: () => `item-${++fileNames}`,
	limitedActions: true,
	topCategoryTitle: (folderName) => {
		if (folderName !== "fragments") return;
		return getCurrentLanguage() === UiLanguage.en ? "Shared fragments" : "Общие фрагменты";
	},
	catalogTitle: () => (getCurrentLanguage() === UiLanguage.en ? "Shared kit" : "Общий набор"),
};

class KitRegistrant implements EventHandlerCollection {
	constructor(private _workspace: Workspace) {}

	mount() {
		this._workspace.events.on("on-entries-read", async ({ mutableEntries }) => {
			await this._workspace.registerCatalog(mutableEntries, { path: FOLDER, name: NAME, behavior });
			await this._workspace.registerCatalog(mutableEntries, { ...INTL, behavior });
			await this._workspace.registerCatalog(mutableEntries, {
				...LOOSE,
				behavior: { readOnlyTopCategories: true },
			});
			await this._workspace.registerCatalog(mutableEntries, { ...NOROOT, behavior: { noRootArticles: true } });
			for (const drop of MULTI_DROPS) await this._workspace.registerCatalog(mutableEntries, multi(drop));
		});
	}
}

let root: string;
let app: Application;
let ctx: Context;
let catalog: Catalog;
let commands: CommandTree;

const runTool = <T>(tool: (context: ToolExecutionContext) => Promise<T>, input: unknown) =>
	tool({ app, ctx, commands, input, tools: [] });

const write = (path: string, content: string) => {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), content);
};

const inKit = (path: string) => FOLDER.join(new Path(path));
const item = <T = Category>(path: string) => catalog.findItemByItemPath(inKit(path)) as T;
const readOnlyError = () => t("catalog.error.read-only-item");
const noRootError = () => t("catalog.error.no-root-articles");

const clientProps = async (path: string, patch: Partial<ClientArticleProps>): Promise<ClientArticleProps> => ({
	...(await app.sitePresenterFactory.fromContext(ctx).serializeArticleProps(item(path), undefined, catalog)),
	...patch,
});

describe("A catalog registered with behavior flags", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-behavior-"));
		process.env.ROOT_PATH = root;

		write("docs/.doc-root.yaml", "title: Docs\n");
		write("docs/a.md", "# A\n");
		write("docs/intro.md", "---\ntitle: Intro\n---\n\nthe docs intro\n");
		write(".workspace/kit/.doc-root.yaml", "title: Kit\nproperties:\n  - name: reviewed\n    type: Flag\n");
		write(".workspace/kit/fragments/_index.md", "---\ntitle: Fragments\norder: 1\n---\n");
		write(".workspace/kit/fragments/first.md", "---\ntitle: First\n---\n\nfirst\n");
		write(".workspace/kit/fragments/xk2p9.md", "untitled\n");
		write(".workspace/kit/templates/_index.md", "---\ntitle: Templates\norder: 2\n---\n");
		write(".workspace/kit/templates/plain.md", "---\ntitle: Plain\n---\n\nplain\n");
		write(".workspace/intl/.doc-root.yaml", "title: Intl\nlanguage: ru\nsupportedLanguages:\n  - ru\n  - en\n");
		write(".workspace/intl/fragments/_index.md", "---\ntitle: Fragments\n---\n");
		write(".workspace/intl/en/_index.md", "---\ntitle: English\n---\n");
		write(".workspace/intl/en/fragments/_index.md", "---\ntitle: Fragments\n---\n");
		write(".workspace/loose/.doc-root.yaml", "title: Loose\nproperties:\n  - name: reviewed\n    type: Flag\n");
		write(".workspace/loose/intro.md", "---\ntitle: Intro\n---\n\nintro\n");
		write(".workspace/loose/notes.md", "---\ntitle: Notes\nproperties:\n  - name: reviewed\n---\n\nnotes\n");
		write(".workspace/loose/readme.md", "---\ntitle: Readme\n---\n\nreadme\n");
		write(
			".workspace/loose/group/_index.md",
			"---\ntitle: Group\nproperties:\n  - name: reviewed\nfields:\n  - name: summary\n    value: kept\n---\n",
		);
		write(".workspace/loose/group/sub/_index.md", "---\ntitle: Sub\n---\n");
		write(".workspace/noroot/.doc-root.yaml", "title: No root\n");
		write(".workspace/noroot/a/_index.md", "---\ntitle: A\norder: 1\n---\n");
		write(".workspace/noroot/a/inner.md", "---\ntitle: Inner\n---\n\ninner\n");
		write(".workspace/noroot/b/_index.md", "---\ntitle: B\norder: 2\n---\n");
		for (const drop of MULTI_DROPS) {
			const at = (path: string) => `${multi(drop).path.value}/${path}`;
			const titled = (title: string, order: number) => `---\ntitle: ${title}\norder: ${order}\n---\n\n${title}\n`;
			write(at(".doc-root.yaml"), "title: Multi\n");
			write(at("s1/_index.md"), titled("S1", 1));
			write(at("s1/a.md"), titled("A", 1));
			write(at("s1/b.md"), titled("B", 2));
			write(at("s2/_index.md"), titled("S2", 2));
			write(at("s2/c.md"), titled("C", 1));
			write(at("s3/_index.md"), titled("S3", 3));
			write(at("s3/d.md"), titled("D", 1));
			write(at("s3/e.md"), titled("E", 2));
		}
		write(`${multi("same").path.value}/s3/x.md`, "---\ntitle: X\norder: 3\n---\n\nX\n");
		write(`${multi("same").path.value}/s3/y.md`, "---\ntitle: Y\norder: 4\n---\n\nY\n");
		write(`${multi("narrow").path.value}/s3/d.md`, "---\ntitle: D\norder: 1.999999\n---\n\nD\n");
		write(`${multi("twins").path.value}/s2/a.md`, "---\ntitle: Twin\norder: 2\n---\n\nTwin\n");
		write(`${multi("links").path.value}/s1/a.md`, "---\ntitle: A\norder: 1\n---\n\n[C](../s2/c.md)\n");
		write(`${multi("links").path.value}/s2/c.md`, "---\ntitle: C\norder: 1\n---\n\n[A](../s1/a.md)\n");
		write(`${multi("mixed").path.value}/s3/f.md`, "---\ntitle: F\norder: 3\n---\n\nF\n");

		app = await getApp();
		// A base user reads everything: CI sets GES_URL, whose anonymous user would read nothing.
		ctx = { ...(await app.contextFactory.fromWeb({ language: "ru" })), user: new User() };
		Reflect.set(app.wm, "_onInit", (ws: Workspace) => [new KitRegistrant(ws)]);
		await app.wm.setWorkspace(app.wm.current().path());
		for (const command of [
			moveArticle,
			createArticle,
			updateContent,
			updateNavigation,
			updateItemProps,
			setContent,
			updateProperty,
			setPermission,
		])
			Reflect.set(command, "_app", app);
		commands = getCommands(app);
	});

	beforeEach(async () => {
		catalog = await app.wm.current().getContextlessCatalog(NAME);
	});

	afterAll(() => {
		rmSync(root, { recursive: true, force: true });
		delete global.app;
	});

	test("tells the client its flags", async () => {
		const sitePresenter = app.sitePresenterFactory.fromContext(ctx);

		expect((await sitePresenter.serializeCatalogProps(catalog)).behavior).toEqual({
			readOnlyTopCategories: true,
			noRootArticles: true,
			lockedArticleUrl: true,
			namedNewArticles: true,
			limitedActions: true,
		});
		const docs = await app.wm.current().getContextlessCatalog("docs");
		expect(Object.values((await sitePresenter.serializeCatalogProps(docs)).behavior)).toEqual([
			false,
			false,
			false,
			false,
			false,
		]);
	});

	describe("keeps a top-level category as it is", () => {
		test("not deleted", async () => {
			await expect(catalog.deleteItem(item("fragments/_index.md").ref)).rejects.toThrow(readOnlyError());
			expect(existsSync(join(root, ".workspace/kit/fragments/_index.md"))).toBe(true);
		});

		test("not moved into another group", async () => {
			const group = item("fragments/_index.md");
			const to = { ...group.ref, path: inKit("templates/fragments/_index.md") };

			await expect(catalog.moveItem(group.ref, to, app.resourceUpdaterFactory.withContext(ctx))).rejects.toThrow(
				readOnlyError(),
			);
			expect(existsSync(join(root, ".workspace/kit/fragments/first.md"))).toBe(true);
		});

		test("not reordered in the navigation", async () => {
			const nav = DragTreeTransformer.getRenderDragNav(
				await app.sitePresenterFactory.fromContext(ctx).getCatalogNav(catalog, ""),
			);
			const [fragments, ...rest] = nav;
			const templatesAt = rest.findIndex((node) => node.data.ref.path === inKit("templates/_index.md").value);
			const reordered = [...rest.slice(0, templatesAt + 1), fragments, ...rest.slice(templatesAt + 1)];

			await expect(
				updateNavigation.do({
					ctx,
					itemPath: "",
					catalogName: NAME,
					draggedItemPaths: [fragments.data.ref.path],
					oldLevNav: nav,
					newLevNav: reordered,
				}),
			).rejects.toThrow(readOnlyError());
			expect(item("fragments/_index.md").props.order).toBe(1);
		});

		test("not renamed or edited", async () => {
			await expect(
				updateItemProps.do({
					ctx,
					catalogName: NAME,
					props: await clientProps("fragments/_index.md", { title: "Renamed" }),
				}),
			).rejects.toThrow(readOnlyError());
			await expect(
				updateContent.do({
					ctx,
					catalogName: NAME,
					articlePath: inKit("fragments/_index.md"),
					tree: { type: "doc", content: [] },
				}),
			).rejects.toThrow(readOnlyError());
			expect(item("fragments/_index.md").props.title).toBe("Fragments");
		});

		test("and has the editor open it read-only, even in markdown mode, unlike its articles", async () => {
			const sitePresenter = app.sitePresenterFactory.fromContext(ctx, false);
			const markdown = { mode: "markdown" as const };

			expect((await sitePresenter.getArticlePageData(item("fragments/_index.md"), catalog, markdown)).mode).toBe(
				"read",
			);
			expect((await sitePresenter.getArticlePageData(item("fragments/first.md"), catalog, markdown)).mode).toBe(
				"markdown",
			);
			expect((await sitePresenter.getArticlePageData(item("fragments/first.md"), catalog)).mode).toBe("edit");
		});

		test("not written as raw markdown or through a property", async () => {
			await expect(
				setContent.do({
					ctx,
					catalogName: NAME,
					articlePath: inKit("fragments/_index.md"),
					content: "changed",
					mode: ArticleSaveMode.File,
				}),
			).rejects.toThrow(readOnlyError());
			await expect(
				updateProperty.do({
					ctx,
					catalogName: NAME,
					articlePath: inKit("fragments/_index.md"),
					propertyName: "reviewed",
					newValue: "true",
				}),
			).rejects.toThrow(readOnlyError());
			expect(item("fragments/_index.md").props.properties ?? []).toEqual([]);
		});

		test("not written by the agent", async () => {
			const result = await runTool(runWriteCatalogItem, {
				catalogName: NAME,
				itemPath: "fragments/",
				content: "agent text",
			});

			expect(result).toMatchObject({ ok: false, error: expect.stringContaining(readOnlyError()) });
			expect(await item("fragments/_index.md").getContent()).not.toContain("agent text");
		});
	});

	describe("creates no article in its root", () => {
		test("neither directly nor through the command", async () => {
			const markdown = "\n\n";
			await expect(catalog.createArticle(app.resourceUpdaterFactory.withContext(ctx), markdown)).rejects.toThrow(
				noRootError(),
			);
			await expect(createArticle.do({ ctx, catalogName: NAME })).rejects.toThrow(noRootError());
			await expect(catalog.createCategory("icons")).rejects.toThrow(noRootError());
			expect(catalog.getRootCategory().items).toHaveLength(2);
		});

		test("nor in the root of a language", async () => {
			const intl = await app.wm.current().getContextlessCatalog(INTL.name);
			const group = intl.findItemByItemPath<Category>(INTL.path.join(new Path("en/fragments/_index.md")));
			const article = await intl.createArticle(app.resourceUpdaterFactory.withContext(ctx), "\n\n", group.ref);
			const to = { ...article.ref, path: INTL.path.join(new Path(`en/${article.getFileName()}.md`)) };

			await expect(intl.moveItem(article.ref, to, app.resourceUpdaterFactory.withContext(ctx))).rejects.toThrow(
				noRootError(),
			);
		});

		test("nor by moving an article there", async () => {
			const article = item("fragments/first.md");
			const to = { ...article.ref, path: inKit("first.md") };

			await expect(
				catalog.moveItem(article.ref, to, app.resourceUpdaterFactory.withContext(ctx)),
			).rejects.toThrow(noRootError());
			expect(existsSync(join(root, ".workspace/kit/fragments/first.md"))).toBe(true);
		});
	});

	test("names the file of a new article with its own function", async () => {
		const group = item("templates/_index.md");
		const article = await catalog.createArticle(app.resourceUpdaterFactory.withContext(ctx), "\n\n", group.ref);

		expect(article.ref.path.value).toBe(`.workspace/kit/templates/item-${fileNames}.md`);
	});

	test("keeps the file name of an article the agent creates", async () => {
		const result = await runTool(runCreateCatalogItem, {
			catalogName: NAME,
			itemPath: "templates/by-agent",
			title: "By agent",
		});

		expect(result).toMatchObject({ ok: true });
		expect(existsSync(join(root, ".workspace/kit/templates/by-agent.md"))).toBe(false);
		expect(existsSync(join(root, `.workspace/kit/templates/item-${fileNames}.md`))).toBe(true);
	});

	test("lets the agent turn no article into a category it could not then move", async () => {
		const result = await runTool(runMoveCatalogItem, {
			catalogName: NAME,
			fromItemPath: "fragments/first",
			toItemPath: "templates/renamed/",
		});

		expect(result).toMatchObject({
			ok: false,
			error: expect.stringContaining(t("catalog.error.locked-article-url")),
		});
		expect(existsSync(join(root, ".workspace/kit/fragments/first.md"))).toBe(true);
		expect(existsSync(join(root, ".workspace/kit/fragments/first/_index.md"))).toBe(false);
	});

	test("keeps the URL of an article when it moves", async () => {
		const result = await runTool(runMoveCatalogItem, {
			catalogName: NAME,
			fromItemPath: "fragments/first",
			toItemPath: "templates/renamed",
		});

		expect(result).toMatchObject({
			ok: false,
			error: expect.stringContaining(t("catalog.error.locked-article-url")),
		});
		expect(existsSync(join(root, ".workspace/kit/fragments/first.md"))).toBe(true);
	});

	test("locks only categories at the top level, not articles", async () => {
		const loose = await app.wm.current().getContextlessCatalog(LOOSE.name);
		const readme = loose.findItemByItemPath(LOOSE.path.join(new Path("readme.md")));
		const group = loose.findItemByItemPath(LOOSE.path.join(new Path("group/_index.md")));

		expect(isReadOnlyItem(loose, readme)).toBe(false);
		expect(isReadOnlyItem(loose, group)).toBe(true);
		await loose.deleteItem(readme.ref);
		expect(existsSync(join(root, ".workspace/loose/readme.md"))).toBe(false);
	});

	test("keeps the URL of an article, yet lets its title change", async () => {
		await expect(
			updateItemProps.do({
				ctx,
				catalogName: NAME,
				props: await clientProps("fragments/first.md", { fileName: "renamed" }),
			}),
		).rejects.toThrow(t("catalog.error.locked-article-url"));
		expect(existsSync(join(root, ".workspace/kit/fragments/first.md"))).toBe(true);

		const updated = await updateItemProps.do({
			ctx,
			catalogName: NAME,
			props: await clientProps("fragments/first.md", { title: "First, retitled" }),
		});
		expect(updated.ref.path).toBe(".workspace/kit/fragments/first.md");
	});

	describe("names a top-level category by its behavior", () => {
		const titles = async () => {
			const nav = await app.sitePresenterFactory.fromContext(ctx).getCatalogNav(catalog, "");
			return nav.map((link) => link.title);
		};

		afterEach(() => {
			cachedSettingsStore.getState().set("general.language", UiLanguage.ru);
		});

		test("in the language current at each read, falling back to the stored title", async () => {
			cachedSettingsStore.getState().set("general.language", UiLanguage.ru);
			expect(item("fragments/_index.md").getTitle()).toBe("Общие фрагменты");
			expect(await titles()).toEqual(["Общие фрагменты", "Templates"]);

			cachedSettingsStore.getState().set("general.language", UiLanguage.en);
			expect(item("fragments/_index.md").getTitle()).toBe("Shared fragments");
			const nested = item("fragments/first.md");
			expect(nested.getTitle()).toBe(nested.props.title);
		});

		test("and never writes that title", async () => {
			const group = item("fragments/_index.md");
			await group.save();

			expect(group.props.title).toBe("Fragments");
			expect(readFileSync(join(root, ".workspace/kit/fragments/_index.md"), "utf8")).toContain(
				"title: Fragments",
			);
		});
	});

	describe("shows an untitled item as untitled, not by the file name it named", () => {
		const untitled = () => t("article.no-name");
		const navTitles = async (groupPath: string) => {
			const nav = await app.sitePresenterFactory.fromContext(ctx).getCatalogNav(catalog, "");
			const group = nav.find((link) => link.ref.path === inKit(groupPath).value) as CategoryLink;
			return group.items.map((link) => link.title);
		};

		test("in a new article, read by its title and in the navigation", async () => {
			const group = item("templates/_index.md");
			const article = await catalog.createArticle(app.resourceUpdaterFactory.withContext(ctx), "\n\n", group.ref);

			expect(article.props.title).toBeFalsy();
			expect(article.getTitle()).toBe(untitled());
			const titles = await navTitles("templates/_index.md");
			expect(titles).toContain(untitled());
			expect(titles).not.toContain(article.getFileName());
		});

		test("in an article read from disk, and in a category made of an untitled article", async () => {
			const loaded = item<Article>("fragments/xk2p9.md");
			const nested = await catalog.createArticle(app.resourceUpdaterFactory.withContext(ctx), "\n\n", loaded.ref);
			const madeOfLoaded = nested.parent;

			expect(loaded.getTitle()).toBe(untitled());
			expect(madeOfLoaded.getFileName()).toBe("xk2p9");
			expect(madeOfLoaded.getTitle()).toBe(untitled());
			expect(await navTitles("fragments/_index.md")).not.toContain("xk2p9");
		});

		test("unlike a folder with no index file, or an article of a catalog that does not name its files", async () => {
			const docs = await app.wm.current().getContextlessCatalog("docs");
			const fs = app.wm.current().getFileStructure();
			const folder = await fs.makeCategory(inKit("fragments/by-hand"), item("fragments/_index.md"), catalog);

			expect(folder.getTitle()).toBe("by-hand");
			expect(docs.findItemByItemPath(new Path("docs/a.md")).getTitle()).toBe("a");
		});
	});

	describe("names the catalog by its behavior", () => {
		const inLanguage = (language: UiLanguage) => cachedSettingsStore.getState().set("general.language", language);

		afterEach(() => inLanguage(UiLanguage.ru));

		test("in the language current at each read, in its header, the catalog lists and the navigation", async () => {
			const entry = app.wm.current().getAllCatalogs().get(NAME);
			const shown = async () => ({
				header: (await app.sitePresenterFactory.fromContext(ctx).serializeCatalogProps(catalog)).title,
				list: (await new Navigation().getCatalogLink(entry)).title,
				root: catalog.getRootCategory().getTitle(),
			});

			inLanguage(UiLanguage.ru);
			expect(await shown()).toEqual({ header: "Общий набор", list: "Общий набор", root: "Общий набор" });

			inLanguage(UiLanguage.en);
			expect(await shown()).toEqual({ header: "Shared kit", list: "Shared kit", root: "Shared kit" });
		});

		test("and never writes that title, nor takes another one", async () => {
			await catalog.updateProps(
				{ ...catalog.props, title: "Renamed" },
				app.resourceUpdaterFactory.withContext(ctx),
			);
			await app.wm.current().getFileStructure().saveCatalog(catalog);

			expect(catalog.props.title).toBe("Общий набор");
			expect(readFileSync(join(root, ".workspace/kit/.doc-root.yaml"), "utf8")).toContain("title: Kit");
		});

		test("and names a reserved catalog name's error in the language current when it is shown", () => {
			const workspace = app.wm.current();
			workspace.reserveCatalogName("reserved-kit", () =>
				getCurrentLanguage() === UiLanguage.en ? "Reserved" : "Занято",
			);

			try {
				inLanguage(UiLanguage.ru);
				expect(workspace.userCatalogNameError("reserved-kit")).toBe("Занято");
				inLanguage(UiLanguage.en);
				expect(workspace.userCatalogNameError("reserved-kit")).toBe("Reserved");
				expect(workspace.reservedCatalogNames()).toContainEqual({ name: "reserved-kit", error: "Reserved" });
			} finally {
				workspace.unreserveCatalogName("reserved-kit");
			}
		});
	});

	describe("in a multilingual catalog", () => {
		let intl: Catalog;
		const intlItem = (path: string) => intl.findItemByItemPath(INTL.path.join(new Path(path))) as Category;

		beforeEach(async () => {
			intl = await app.wm.current().getContextlessCatalog(INTL.name);
		});

		test("treats the groups of every language as top-level, and a language itself as neither", () => {
			expect(isReadOnlyItem(intl, intlItem("fragments/_index.md"))).toBe(true);
			expect(isReadOnlyItem(intl, intlItem("en/fragments/_index.md"))).toBe(true);
			expect(isReadOnlyItem(intl, intlItem("en/_index.md"))).toBe(false);
			expect(() => assertCanAddTo(intl, intlItem("en/_index.md"), ItemType.article)).toThrow(noRootError());
		});

		test("names the groups of every language by the behavior, and a language by its own title", () => {
			cachedSettingsStore.getState().set("general.language", UiLanguage.ru);
			expect(intlItem("fragments/_index.md").getTitle()).toBe("Общие фрагменты");
			expect(intlItem("en/fragments/_index.md").getTitle()).toBe("Общие фрагменты");
			expect(intlItem("en/_index.md").getTitle()).toBe("English");
		});

		test("names the copies of a new article in other languages as the article", async () => {
			const group = intlItem("fragments/_index.md");

			const article = await intl.createArticle(app.resourceUpdaterFactory.withContext(ctx), "\n\n", group.ref);

			const name = article.getFileName();
			expect(existsSync(join(root, `.workspace/intl/fragments/${name}.md`))).toBe(true);
			expect(existsSync(join(root, `.workspace/intl/en/fragments/${name}.md`))).toBe(true);
		});

		test("still adds a language", async () => {
			intl.props.supportedLanguages.push(ContentLanguage.de);
			const german = await intl.createCategory(ContentLanguage.de);

			expect(german.ref.path.value).toBe(".workspace/intl/de/_index.md");
			await expect(intl.createCategory("icons")).rejects.toThrow(noRootError());
		});
	});

	describe("checks a move in one call", () => {
		let loose: Catalog;
		let noroot: Catalog;
		let docs: Catalog;
		const at = (from: Catalog, path: string): Item => from.findItemByItemPath(from.basePath.join(new Path(path)));
		const nestingError = () => t("catalog.error.top-level-article-nesting");
		const newGroupError = () => t("catalog.error.no-new-groups");

		beforeEach(async () => {
			loose = await app.wm.current().getContextlessCatalog(LOOSE.name);
			noroot = await app.wm.current().getContextlessCatalog(NOROOT.name);
			docs = await app.wm.current().getContextlessCatalog("docs");
		});

		test("refuses a read-only item wherever it goes", () => {
			expect(() => assertCanMoveItem({ source: loose, item: at(loose, "group/_index.md") })).toThrow(
				readOnlyError(),
			);
		});

		test("refuses a top-level article that would become a category, and keeps the URL", () => {
			const intro = at(loose, "intro.md");

			expect(() => assertCanMoveItem({ source: loose, item: intro })).not.toThrow();
			expect(() => assertCanMoveItem({ source: loose, item: intro, asType: ItemType.category })).toThrow(
				nestingError(),
			);
			const first = item("fragments/first.md");
			expect(() => assertCanMoveItem({ source: catalog, item: first, fileName: "first" })).not.toThrow();
			expect(() => assertCanMoveItem({ source: catalog, item: first, fileName: "renamed" })).toThrow(
				t("catalog.error.locked-article-url"),
			);
		});

		test("checks the parent only when it is given, even the item's own", () => {
			const group = at(noroot, "a/_index.md");

			expect(() => assertCanMoveItem({ source: noroot, item: group })).not.toThrow();
			expect(() => assertCanMoveItem({ source: noroot, item: group, parent: group.parent })).toThrow(
				noRootError(),
			);
		});

		test("nests under an article parent only where it would not become a locked group", () => {
			expect(() =>
				assertCanMoveItem({ source: loose, item: at(loose, "notes.md"), parent: at(loose, "intro.md") }),
			).toThrow(nestingError());
			expect(() =>
				assertCanMoveItem({ source: docs, item: at(docs, "a.md"), parent: at(docs, "intro.md") }),
			).not.toThrow();
		});

		test("adds a group to the top level only where groups are not locked", () => {
			const root = loose.getRootCategory();

			expect(() => assertCanMoveItem({ source: loose, item: at(loose, "notes.md"), parent: root })).not.toThrow();
			expect(() =>
				assertCanMoveItem({ source: loose, item: at(loose, "group/sub/_index.md"), parent: root }),
			).toThrow(newGroupError());
		});

		test("checks the item in its own catalog and the parent in the target one", () => {
			const a = at(docs, "a.md");

			expect(() => assertCanMoveItem({ source: docs, item: a, parent: noroot.getRootCategory() })).not.toThrow();
			expect(() =>
				assertCanMoveItem({ source: docs, item: a, target: noroot, parent: noroot.getRootCategory() }),
			).toThrow(noRootError());
			expect(() =>
				assertCanMoveItem({
					source: docs,
					item: a,
					target: loose,
					parent: loose.getRootCategory(),
					asType: ItemType.category,
				}),
			).toThrow(newGroupError());
			expect(() =>
				assertCanMoveItem({
					source: loose,
					item: at(loose, "intro.md"),
					target: docs,
					parent: docs.getRootCategory(),
					asType: ItemType.category,
				}),
			).toThrow(nestingError());
		});
	});

	describe("with read-only groups and articles at the top level", () => {
		let loose: Catalog;
		const inLoose = (path: string) => LOOSE.path.join(new Path(path));
		const onDisk = (path: string) => existsSync(join(root, ".workspace/loose", path));
		const nestingError = () => t("catalog.error.top-level-article-nesting");

		beforeEach(async () => {
			loose = await app.wm.current().getContextlessCatalog(LOOSE.name);
		});

		test("nests nothing under a top-level article, which would become a locked group", async () => {
			const intro = loose.findItemByItemPath(inLoose("intro.md"));

			await expect(
				loose.createArticle(app.resourceUpdaterFactory.withContext(ctx), "\n\n", intro.ref),
			).rejects.toThrow(nestingError());
			expect(onDisk("intro.md")).toBe(true);
			expect(onDisk("intro/_index.md")).toBe(false);
		});

		test("moves no top-level article to another catalog, and replaces nothing there", async () => {
			await expect(
				moveArticle.do({
					ctx,
					setName: "intro",
					setTitle: "Intro",
					articlePath: inLoose("intro.md"),
					sourceCatalogName: LOOSE.name,
					targetWorkspacePath: app.wm.current().path(),
					targetCatalogName: "docs",
					resolution: "replace",
				}),
			).rejects.toThrow(nestingError());
			expect(readFileSync(join(root, "docs/intro.md"), "utf8")).toContain("the docs intro");
			expect(onDisk("intro.md")).toBe(true);
			expect(onDisk("intro/_index.md")).toBe(false);
			expect(existsSync(join(root, "docs/intro"))).toBe(false);
		});

		test("lets the agent turn no top-level article into a category", async () => {
			for (const toItemPath of ["intro/", "group/intro/"]) {
				const result = await runTool(runMoveCatalogItem, {
					catalogName: LOOSE.name,
					fromItemPath: "intro",
					toItemPath,
				});

				expect(result).toMatchObject({ ok: false, error: expect.stringContaining(nestingError()) });
			}
			expect(onDisk("intro.md")).toBe(true);
			expect(onDisk("intro/_index.md")).toBe(false);
		});

		test("takes no drop into a top-level article", async () => {
			const nav = DragTreeTransformer.getRenderDragNav(
				await app.sitePresenterFactory.fromContext(ctx).getCatalogNav(loose, ""),
			);
			const intro = nav.find((node) => node.data.ref.path === inLoose("intro.md").value);
			const notes = nav.find((node) => node.data.ref.path === inLoose("notes.md").value);
			const dropped = nav.map((node) => (node === notes ? { ...node, parent: intro.id } : node));

			await expect(
				updateNavigation.do({
					ctx,
					itemPath: "",
					catalogName: LOOSE.name,
					draggedItemPaths: [notes.data.ref.path],
					oldLevNav: nav,
					newLevNav: dropped,
				}),
			).rejects.toThrow(nestingError());
			expect(onDisk("intro.md")).toBe(true);
			expect(onDisk("notes.md")).toBe(true);
		});

		test("removes a property from no article when a read-only group carries it", async () => {
			const property = new CatalogProperty(
				await app.wm.current().getCatalog(LOOSE.name, ctx),
				app.resourceUpdaterFactory,
			);

			await expect(property.remove(inLoose("notes.md"), "reviewed")).rejects.toThrow(readOnlyError());
			expect(readFileSync(join(root, ".workspace/loose/notes.md"), "utf8")).toContain("reviewed");
			expect(loose.findItemByItemPath(inLoose("notes.md")).props.properties).toHaveLength(1);
		});
	});

	describe("with read-only groups", () => {
		let loose: Catalog;
		const inLoose = (path: string) => LOOSE.path.join(new Path(path));
		const onDisk = (path: string) => existsSync(join(root, ".workspace/loose", path));
		const newGroupError = () => t("catalog.error.no-new-groups");

		beforeEach(async () => {
			loose = await app.wm.current().getContextlessCatalog(LOOSE.name);
		});

		test("gets no new group, created or moved in", async () => {
			const sub = loose.findItemByItemPath(inLoose("group/sub/_index.md"));
			const mru = app.resourceUpdaterFactory.withContext(ctx);

			await expect(loose.createCategory("fresh")).rejects.toThrow(newGroupError());
			await expect(loose.moveItem(sub.ref, { ...sub.ref, path: inLoose("sub/_index.md") }, mru)).rejects.toThrow(
				newGroupError(),
			);
			expect(onDisk("fresh")).toBe(false);
			expect(onDisk("group/sub/_index.md")).toBe(true);
		});

		test("gets no new group from the agent, the navigation or another catalog", async () => {
			const created = await runTool(runCreateCatalogItem, {
				catalogName: LOOSE.name,
				itemPath: "fresh/",
				title: "Fresh",
			});
			expect(created).toMatchObject({ ok: false, error: expect.stringContaining(newGroupError()) });

			const nav = DragTreeTransformer.getRenderDragNav(
				await app.sitePresenterFactory.fromContext(ctx).getCatalogNav(loose, ""),
			);
			const sub = nav.find((node) => node.data.ref.path === inLoose("group/sub/_index.md").value);
			const atRoot = nav.map((node) =>
				node === sub ? { ...node, parent: DragTreeTransformer.getRootId() } : node,
			);
			await expect(
				updateNavigation.do({
					ctx,
					itemPath: "",
					catalogName: LOOSE.name,
					draggedItemPaths: [sub.data.ref.path],
					oldLevNav: nav,
					newLevNav: atRoot,
				}),
			).rejects.toThrow(newGroupError());

			await expect(
				moveArticle.do({
					ctx,
					setName: "a",
					setTitle: "A",
					articlePath: new Path("docs/a.md"),
					sourceCatalogName: "docs",
					targetWorkspacePath: app.wm.current().path(),
					targetCatalogName: LOOSE.name,
				}),
			).rejects.toThrow(newGroupError());

			expect(onDisk("fresh")).toBe(false);
			expect(onDisk("group/sub/_index.md")).toBe(true);
			expect(existsSync(join(root, "docs/a.md"))).toBe(true);
		});

		test("keeps a group's permissions and template fields", async () => {
			const group = loose.findItemByItemPath(inLoose("group/_index.md"));

			await expect(
				setPermission.do({
					ctx,
					catalogName: LOOSE.name,
					path: inLoose("group/_index.md"),
					permissions: new Permission(["secret"]),
				}),
			).rejects.toThrow(readOnlyError());
			await expect(
				loose.customProviders.templateProvider.removeTemplateArticleField(
					inLoose("group/_index.md").value,
					"summary",
					app.resourceUpdaterFactory,
					ctx,
				),
			).rejects.toThrow(readOnlyError());

			expect(group.props.fields).toEqual([{ name: "summary", value: "kept" }]);
			expect(group.neededPermission.getValues()).toEqual([]);
		});

		test("takes new children into a group, which itself stays locked", async () => {
			const group = () => loose.findItemByItemPath<Category>(inLoose("group/_index.md"));
			const mru = app.resourceUpdaterFactory.withContext(ctx);

			const article = await loose.createArticle(mru, "\n\n", group().ref);
			const byCommand = await createArticle.do({
				ctx,
				catalogName: LOOSE.name,
				parentPath: inLoose("group/_index.md"),
			});
			await loose.createCategory("inner", group().ref);
			const intro = loose.findItemByItemPath(inLoose("intro.md"));
			await loose.moveItem(intro.ref, { ...intro.ref, path: inLoose("group/intro.md") }, mru);

			const nav = DragTreeTransformer.getRenderDragNav(
				await app.sitePresenterFactory.fromContext(ctx).getCatalogNav(loose, ""),
			);
			const groupNode = nav.find((node) => node.data.ref.path === inLoose("group/_index.md").value);
			const notes = nav.find((node) => node.data.ref.path === inLoose("notes.md").value);
			await updateNavigation.do({
				ctx,
				itemPath: "",
				catalogName: LOOSE.name,
				draggedItemPaths: [notes.data.ref.path],
				oldLevNav: nav,
				newLevNav: nav.map((node) => (node === notes ? { ...node, parent: groupNode.id } : node)),
			});

			const byAgent = await runTool(runCreateCatalogItem, {
				catalogName: LOOSE.name,
				itemPath: "group/by-agent/",
				title: "By agent",
			});
			loose = await app.wm.current().getContextlessCatalog(LOOSE.name);

			expect(byAgent).toMatchObject({ ok: true });
			expect(byCommand.pathname).toMatch(/\/group\/[^/]+$/);
			for (const child of [
				`${article.getFileName()}.md`,
				"inner/_index.md",
				"intro.md",
				"notes.md",
				"by-agent/_index.md",
			])
				expect(onDisk(`group/${child}`)).toBe(true);
			expect(isReadOnlyItem(loose, loose.findItemByItemPath(inLoose("group/inner/_index.md")))).toBe(false);
			await expect(loose.deleteItem(group().ref)).rejects.toThrow(readOnlyError());
			expect(group().props.title).toBe("Group");
		});
	});

	describe("with no articles at the top level", () => {
		let noroot: Catalog;
		const inNoRoot = (path: string) => NOROOT.path.join(new Path(path));
		const topLevel = () => noroot.getRootCategory().items.map((item) => item.getFileName());

		beforeEach(async () => {
			noroot = await app.wm.current().getContextlessCatalog(NOROOT.name);
		});

		const navWith = async (
			moved: (node: ReturnType<typeof DragTreeTransformer.getRenderDragNav>[number]) => unknown,
		) => {
			const nav = DragTreeTransformer.getRenderDragNav(
				await app.sitePresenterFactory.fromContext(ctx).getCatalogNav(noroot, ""),
			);
			return {
				nav,
				find: (path: string) => nav.find((node) => node.data.ref.path === inNoRoot(path).value),
				moved,
			};
		};

		test("still reorders the top level", async () => {
			const { nav, find } = await navWith(() => null);
			const b = find("b/_index.md");

			await updateNavigation.do({
				ctx,
				itemPath: "",
				catalogName: NOROOT.name,
				draggedItemPaths: [b.data.ref.path],
				oldLevNav: nav,
				newLevNav: [b, ...nav.filter((node) => node !== b)],
			});

			noroot = await app.wm.current().getContextlessCatalog(NOROOT.name);
			expect(topLevel()).toEqual(["b", "a"]);
		});

		test("takes nothing new there", async () => {
			const { nav, find } = await navWith(() => null);
			const inner = find("a/inner.md");
			const atRoot = nav.map((node) =>
				node === inner ? { ...node, parent: DragTreeTransformer.getRootId() } : node,
			);

			await expect(
				updateNavigation.do({
					ctx,
					itemPath: "",
					catalogName: NOROOT.name,
					draggedItemPaths: [inner.data.ref.path],
					oldLevNav: nav,
					newLevNav: atRoot,
				}),
			).rejects.toThrow(noRootError());
			expect(existsSync(join(root, ".workspace/noroot/a/inner.md"))).toBe(true);
		});
	});

	describe("moves several items in one drop", () => {
		const open = async (drop: (typeof MULTI_DROPS)[number], openPath = "") => {
			const { path, name } = multi(drop);
			const source = await app.wm.current().getContextlessCatalog(name);
			const refPath = (file: string) => path.join(new Path(file)).value;
			const itemPath = openPath && refPath(openPath);
			const nav = DragTreeTransformer.getRenderDragNav(
				await app.sitePresenterFactory.fromContext(ctx).getCatalogNav(source, itemPath),
			);
			const node = (file: string) => nav.find((n) => n.data.ref.path === refPath(file));
			const onDisk = (file: string) => existsSync(join(root, path.value, file));
			const category = (category: string) => source.findItemByItemPath<Category>(path.join(new Path(category)));

			const move = (files: string[], parent: string, before?: string) => {
				const dragged = files.map(node);
				const rest = nav.filter((n) => !dragged.includes(n));
				const at = before ? rest.indexOf(node(before)) : rest.length;
				const newLevNav = [
					...rest.slice(0, at),
					...dragged.map((n) => ({ ...n, parent: node(parent).id })),
					...rest.slice(at),
				];
				return updateNavigation.do({
					ctx,
					itemPath,
					catalogName: name,
					draggedItemPaths: dragged.map((n) => n.data.ref.path),
					oldLevNav: nav,
					newLevNav,
				});
			};

			const navChildren = (parent: string) =>
				nav.filter((n) => n.parent === node(parent).id).map((n) => n.data.ref.path);

			return { refPath, onDisk, category, navChildren, move };
		};

		test("puts them at the end of another category, in their order", async () => {
			const { onDisk, category, move } = await open("end");

			await move(["s1/a.md", "s1/b.md", "s2/c.md"], "s3/_index.md");

			for (const file of ["a", "b", "c"]) expect(onDisk(`s3/${file}.md`)).toBe(true);
			expect(onDisk("s1/a.md")).toBe(false);
			expect(category("s3/_index.md").items.map((i) => i.getFileName())).toEqual(["d", "e", "a", "b", "c"]);
		});

		test("puts them between two articles, in their order", async () => {
			const { category, move } = await open("between");

			await move(["s1/a.md", "s1/b.md", "s2/c.md"], "s3/_index.md", "s3/e.md");

			const s3 = category("s3/_index.md").items;
			expect(s3.map((i) => i.getFileName())).toEqual(["d", "a", "b", "c", "e"]);
		});

		test("gives the items put between two articles distinct ascending orders", async () => {
			const { category, move } = await open("orders");

			await move(["s1/a.md", "s1/b.md", "s2/c.md"], "s3/_index.md", "s3/e.md");

			const orders = category("s3/_index.md").items.map((i) => i.order);
			expect(new Set(orders).size).toBe(orders.length);
			expect(orders).toEqual([...orders].sort((x, y) => x - y));
		});

		test("reorders items of one category between their siblings", async () => {
			const { move } = await open("same");

			await move(["s3/x.md", "s3/y.md"], "s3/_index.md", "s3/e.md");

			const { refPath, navChildren } = await open("same");
			expect(navChildren("s3/_index.md")).toEqual(["s3/d.md", "s3/x.md", "s3/y.md", "s3/e.md"].map(refPath));
		});

		test("renumbers the siblings when the gap between them is too narrow for the items", async () => {
			const { category, move } = await open("narrow");

			await move(["s1/a.md", "s1/b.md"], "s3/_index.md", "s3/e.md");

			const s3 = category("s3/_index.md").items;
			const orders = s3.map((i) => i.order);
			expect(s3.map((i) => i.getFileName())).toEqual(["d", "a", "b", "e"]);
			expect(new Set(orders).size).toBe(orders.length);
			expect(orders).toEqual([...orders].sort((x, y) => x - y));
		});

		test("keeps both of two items with the same file name", async () => {
			const { category, move } = await open("twins");

			await move(["s1/a.md", "s2/a.md"], "s3/_index.md");

			const paths = category("s3/_index.md").items.map((i) => i.ref.path.value);
			const bodies = paths.map((path) => readFileSync(join(root, path), "utf8"));
			expect(new Set(paths).size).toBe(4);
			expect(bodies.filter((body) => body.includes("title: A\n"))).toHaveLength(1);
			expect(bodies.filter((body) => body.includes("title: Twin\n"))).toHaveLength(1);
		});

		test("turns the article they are dropped into into a category holding them", async () => {
			const { onDisk, category, move } = await open("into");

			await move(["s1/b.md", "s2/c.md"], "s3/d.md");

			expect(onDisk("s3/d/_index.md")).toBe(true);
			expect(onDisk("s3/d/b.md")).toBe(true);
			expect(onDisk("s3/d/c.md")).toBe(true);
			expect(category("s3/d/_index.md").items.map((i) => i.getFileName())).toEqual(["b", "c"]);
		});

		test("keeps the open article current under its new path", async () => {
			const { refPath, move } = await open("open", "s1/a.md");

			const nav = await move(["s1/a.md", "s1/b.md", "s2/c.md"], "s3/_index.md");

			expect(nav.find((n) => n.data.isCurrentLink)?.data.ref.path).toBe(refPath("s3/a.md"));
		});

		test("keeps the links between the items it moves", async () => {
			const { onDisk, move } = await open("links");
			const linkIn = (file: string) => readFileSync(join(root, multi("links").path.value, file), "utf8");
			const target = (file: string, link: string) =>
				new Path(file).parentDirectoryPath.join(new Path(link.match(/\]\((.+)\)/)[1])).value;

			await move(["s1/a.md", "s2/c.md"], "s3/_index.md");

			expect(onDisk("s3/a.md")).toBe(true);
			expect(onDisk("s3/c.md")).toBe(true);
			expect(target("s3/a.md", linkIn("s3/a.md"))).toBe("s3/c.md");
			expect(target("s3/c.md", linkIn("s3/c.md"))).toBe("s3/a.md");
		});

		test("puts an item already in the category and one from another category between two siblings", async () => {
			const { onDisk, category, move } = await open("mixed");

			await move(["s1/a.md", "s3/d.md"], "s3/_index.md", "s3/f.md");

			const s3 = category("s3/_index.md").items;
			const orders = s3.map((i) => i.order);
			expect(s3.map((i) => i.getFileName())).toEqual(["e", "a", "d", "f"]);
			expect(orders).toEqual([...orders].sort((x, y) => x - y));
			expect(new Set(orders).size).toBe(orders.length);
			expect(onDisk("s3/a.md")).toBe(true);
			expect(onDisk("s3/d.md")).toBe(true);
			expect(onDisk("s1/a.md")).toBe(false);
		});

		test("moves none of them when one may not go there", async () => {
			const noroot = await app.wm.current().getContextlessCatalog(NOROOT.name);
			const inNoRoot = (path: string) => NOROOT.path.join(new Path(path)).value;
			const nav = DragTreeTransformer.getRenderDragNav(
				await app.sitePresenterFactory.fromContext(ctx).getCatalogNav(noroot, ""),
			);
			const inner = nav.find((n) => n.data.ref.path === inNoRoot("a/inner.md"));
			const b = nav.find((n) => n.data.ref.path === inNoRoot("b/_index.md"));
			const bOrder = noroot.findItemByItemPath(NOROOT.path.join(new Path("b/_index.md"))).order;
			const rest = nav.filter((n) => n !== inner && n !== b);

			await expect(
				updateNavigation.do({
					ctx,
					itemPath: "",
					catalogName: NOROOT.name,
					draggedItemPaths: [b.data.ref.path, inner.data.ref.path],
					oldLevNav: nav,
					newLevNav: [{ ...b }, { ...inner, parent: DragTreeTransformer.getRootId() }, ...rest],
				}),
			).rejects.toThrow(noRootError());
			expect(existsSync(join(root, ".workspace/noroot/a/inner.md"))).toBe(true);
			expect(noroot.findItemByItemPath(NOROOT.path.join(new Path("b/_index.md"))).order).toBe(bOrder);
		});
	});
});
