import type { CatalogBehavior } from "@core/FileStructue/Catalog/CatalogBehavior";
import type { CatalogProps } from "@core/FileStructue/Catalog/CatalogProps";
import type { Item } from "@core/FileStructue/Item/Item";
import HiddenRules from "@core/FileStructue/Rules/HiddenRules/HiddenRule";
import { runListCatalogs } from "@ext/agent/mcp/tools/listCatalogs";
import Navigation from "@ext/navigation/catalog/main/logic/Navigation";
import User from "@ext/security/logic/User/User";
import SEOGenerator from "@ext/seoGenerator/SEOGenerator";

type FakeItem = {
	props: { hidden?: boolean };
	parent: FakeItem | null;
	items: FakeItem[];
	logicPath: string;
	ref: { path: string };
};

const item = (logicPath: string, parent: FakeItem | null, props: FakeItem["props"] = {}): FakeItem => {
	const created: FakeItem = { props, parent, items: [], logicPath, ref: { path: `${logicPath}.md` } };
	parent?.items.push(created);
	return created;
};

const catalog = (name: string, props: CatalogProps, behavior: CatalogBehavior = {}) => {
	const root = item(name, null, props);
	const top = item(`${name}/top`, root);
	return {
		name,
		props,
		behavior,
		root,
		top,
		repo: {},
		getPathname: async (target?: FakeItem) => target?.logicPath ?? name,
		getRootCategory: () => root,
		getItems: () => [top],
	};
};

const hidden = catalog("secret", { title: "Secret", hidden: true });
const unlisted = catalog("kit", { title: "Kit" }, { unlisted: true });
const shown = catalog("docs", { title: "Docs" });
const all = [hidden, unlisted, shown];

const workspace = {
	getAllCatalogs: () => new Map<string, unknown>(all.map((c) => [c.name, c])),
	getContextlessCatalog: async (name: string) => all.find((c) => c.name === name),
	getFileProvider: () => ({ getStat: async () => null }),
};

const mountedNavigation = () => {
	const nav = new Navigation();
	new HiddenRules(nav).mount();
	return nav;
};

describe("A catalog hidden in its doc-root", () => {
	test("stays off the catalog list and has no link", async () => {
		const nav = mountedNavigation();

		expect((await nav.getCatalogsLink(all as never)).map((link) => link.name)).toEqual(["docs"]);
		expect(await nav.getCatalogLink(hidden as never)).toBeNull();
	});

	test("hides its articles, so they do not open by a direct link", () => {
		const filter = new HiddenRules().getItemFilter();

		expect(filter(hidden.top as unknown as Item, hidden as never)).toBe(false);
		expect(filter(shown.top as unknown as Item, shown as never)).toBe(true);
	});
});

describe("An unlisted catalog", () => {
	test("stays off the catalog list, yet keeps its link", async () => {
		const nav = mountedNavigation();

		expect((await nav.getCatalogsLink(all as never)).map((link) => link.name)).toEqual(["docs"]);
		expect((await nav.getCatalogLink(unlisted as never))?.pathname).toBe("kit");
	});

	test("keeps its articles open by a direct link", () => {
		const filter = new HiddenRules().getItemFilter();

		expect(filter(unlisted.top as unknown as Item, unlisted as never)).toBe(true);
	});
});

describe("A hidden or unlisted catalog", () => {
	test("is not listed to the agent", async () => {
		const result = await runListCatalogs({
			app: { wm: { current: () => workspace } },
			ctx: { user: new User() },
		} as never);

		expect(result.ok).toBe(true);
		expect(result.data).toEqual({ catalogs: [{ name: "docs", title: "Docs" }] });
	});

	test("stays out of the sitemap", async () => {
		const seo = new SEOGenerator(workspace as never, [new HiddenRules().getItemFilter()]);

		const index = await seo.generateSitemapIndex("https://docs.test/api/sitemap");
		expect(index).toContain("https://docs.test/api/sitemap/docs");
		expect(index).not.toContain("secret");
		expect(index).not.toContain("kit");

		expect(await seo.generateCatalogSitemap("https://docs.test", unlisted as never)).not.toContain("<url>");
		expect(await seo.generateCatalogSitemap("https://docs.test", shown as never)).toContain("docs/top");
	});
});
