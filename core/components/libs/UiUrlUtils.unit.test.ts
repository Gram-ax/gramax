import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { CategoryLink, ItemLink } from "@ext/navigation/NavigationLinks";
import UiUrlUtils from "./UiUrlUtils";

const article = (pathname: string): ItemLink => ({ pathname, type: ItemType.article }) as ItemLink;

const category = (pathname: string, items: ItemLink[], isGroup = false): CategoryLink =>
	({
		pathname,
		type: ItemType.category,
		items,
		...(isGroup ? { options: { grouping: [{ id: "status", values: ["wip"] }] } } : {}),
	}) as CategoryLink;

describe("UiUrlUtils.getArticleLinks", () => {
	it("keeps a folder, which is an article of its own", () => {
		const links = UiUrlUtils.getArticleLinks([category("guide", [article("guide/install")])]);

		expect(links.map((link) => link.pathname)).toEqual(["guide", "guide/install"]);
	});

	it("skips a view's group node, which has no page behind it", () => {
		const links = UiUrlUtils.getArticleLinks([category("#group/wip", [article("install")], true)]);

		expect(links.map((link) => link.pathname)).toEqual(["install"]);
	});
});
