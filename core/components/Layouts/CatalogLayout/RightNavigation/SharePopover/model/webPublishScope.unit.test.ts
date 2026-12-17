import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { CategoryLink, ItemLink } from "@ext/navigation/NavigationLinks";
import { levelOfScope, scopeTitlePathOf, webPublishTargetsFor } from "./webPublishScope";

const CATALOG = { name: "docs", title: "Docs" };

const article = (path: string, title: string) =>
	({ type: ItemType.article, title, ref: { path, storageId: "s" } }) as unknown as ItemLink;
const category = (path: string, title: string, items: ItemLink[]) =>
	({ type: ItemType.category, title, items, ref: { path, storageId: "s" } }) as unknown as CategoryLink;

const PLANS = article("docs/prd/cloud/plans.md", "Plans");
const CLOUD = category("docs/prd/cloud/_index.md", "Cloud", [PLANS]);
const LINKS = [category("docs/prd/_index.md", "PRD", [CLOUD])];

describe("webPublishTargetsFor", () => {
	it("hosts a section as its folder and the section's own page as its index file", () => {
		expect(webPublishTargetsFor({ links: LINKS, article: CLOUD, catalog: CATALOG, category: CLOUD })).toEqual([
			{ level: "catalog", scopePath: "", titlePath: ["Docs"] },
			{ level: "category", scopePath: "prd/cloud", titlePath: ["Docs", "PRD", "Cloud"] },
			{ level: "article", scopePath: "prd/cloud/_index.md", titlePath: ["Docs", "PRD", "Cloud"] },
		]);
	});

	it("offers an article without a section", () => {
		expect(webPublishTargetsFor({ links: LINKS, article: PLANS, catalog: CATALOG, category: null })).toEqual([
			{ level: "catalog", scopePath: "", titlePath: ["Docs"] },
			{ level: "article", scopePath: "prd/cloud/plans.md", titlePath: ["Docs", "PRD", "Cloud", "Plans"] },
		]);
	});

	it("offers only the catalog outside an article", () => {
		expect(webPublishTargetsFor({ links: LINKS, article: null, catalog: CATALOG, category: null })).toEqual([
			{ level: "catalog", scopePath: "", titlePath: ["Docs"] },
		]);
	});
});

describe("scopeTitlePathOf", () => {
	it.each([
		["", ["Docs"]],
		["prd/cloud", ["Docs", "PRD", "Cloud"]],
		["prd/cloud/_index.md", ["Docs", "PRD", "Cloud"]],
		["prd/cloud/plans.md", ["Docs", "PRD", "Cloud", "Plans"]],
	])("names the site of %j by the titles down to it", (scopePath, titlePath) => {
		expect(scopeTitlePathOf(LINKS, CATALOG, scopePath)).toEqual(titlePath);
	});

	it.each([
		["prd/gone", ["Docs", "prd", "gone"]],
		["prd/gone/_index.md", ["Docs", "prd", "gone"]],
		["prd/gone.md", ["Docs", "prd", "gone"]],
	])("names the site of %j, gone from the catalog, by its folders", (scopePath, titlePath) => {
		expect(scopeTitlePathOf(LINKS, CATALOG, scopePath)).toEqual(titlePath);
	});

	it("leaves grouping sections out, as the navigation does", () => {
		const guide = article("docs/group/guide.md", "Guide");
		const group = {
			...category("docs/group/_index.md", "Group", [guide]),
			options: { grouping: true },
		} as unknown as CategoryLink;

		expect(scopeTitlePathOf([group], CATALOG, "group/guide.md")).toEqual(["Docs", "Guide"]);
		expect(scopeTitlePathOf([group], CATALOG, "group")).toEqual(["Docs", "Group"]);
	});
});

describe("levelOfScope", () => {
	it.each([
		["", "catalog"],
		["prd/cloud", "category"],
		["prd/cloud/plans.md", "article"],
	])("takes %j for the %s level", (scopePath, level) => {
		expect(levelOfScope(scopePath)).toBe(level);
	});
});
