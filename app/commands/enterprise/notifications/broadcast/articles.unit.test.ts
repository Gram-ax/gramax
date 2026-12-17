/** @jest-environment node */
import type Context from "@core/Context/Context";
import { Category } from "@core/FileStructue/Category/Category";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import articles from "./articles";

const article = (path: string, hidden = false) => ({
	type: ItemType.article,
	props: { hidden },
	ref: { path: { value: path } },
	getTitle: () => path,
});

const section = (path: string, items: ReturnType<typeof article>[], hidden = false) => ({
	...article(path, hidden),
	type: ItemType.category,
	items,
	getFilteredItems: Category.prototype.getFilteredItems,
});

test("article options apply catalog rules at every depth and skip hidden sections", async () => {
	const root = section("root", [
		section("guides", [
			article("rates.md"),
			article("draft.md", true),
			section("internal", [article("handbook.md")], true),
		]),
		section("reference", [section("faqs", [article("opening.md")])]),
	]);
	const catalog = { name: "catalog", props: {}, getRootCategory: () => root };
	Reflect.set(articles, "_app", { wm: { current: () => ({ getCatalog: async () => catalog }) } });
	const result = await articles.do({ ctx: { user: { type: "base" } } as Context, catalogName: "catalog" });
	expect(result.map(({ refPath, type, breadcrumb }) => [refPath, type, breadcrumb])).toEqual([
		["guides", ItemType.category, []],
		["rates.md", ItemType.article, ["guides"]],
		["reference", ItemType.category, []],
		["faqs", ItemType.category, ["reference"]],
		["opening.md", ItemType.article, ["reference", "faqs"]],
	]);
});
