import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { CategoryLink, ItemLink } from "@ext/navigation/NavigationLinks";
import { catalogTemplateBlock } from "./catalogTemplateBlock";

const article = (title: string, usesCatalogTemplate = false): ItemLink =>
	({ type: ItemType.article, title, ...(usesCatalogTemplate && { options: { usesCatalogTemplate } }) }) as ItemLink;

const section = (title: string, items: ItemLink[], usesCatalogTemplate = false): CategoryLink =>
	({ ...article(title, usesCatalogTemplate), type: ItemType.category, items }) as CategoryLink;

describe("Moving an item out of its catalog, as the template it uses allows", () => {
	test("is blocked for an article made from a template of its catalog", () => {
		expect(catalogTemplateBlock(article("Local", true))).toEqual({ kind: "self" });
	});

	test("is allowed for an article made from a shared template or from none", () => {
		expect(catalogTemplateBlock(article("Shared"))).toBeNull();
		expect(catalogTemplateBlock(undefined)).toBeNull();
	});

	test("is blocked for a section, naming the article inside that uses such a template", () => {
		const nested = section("Section", [article("Plain"), section("Sub", [article("Deep", true)])]);

		expect(catalogTemplateBlock(nested)).toEqual({ kind: "inside", title: "Deep" });
	});

	test("names the section itself first when it is made from a template of its catalog", () => {
		expect(catalogTemplateBlock(section("Section", [article("Deep", true)], true))).toEqual({ kind: "self" });
	});

	test("is allowed for a section whose articles use no template of the catalog", () => {
		expect(catalogTemplateBlock(section("Section", [article("Plain"), section("Sub", [])]))).toBeNull();
	});
});
