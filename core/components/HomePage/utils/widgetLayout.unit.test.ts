/** @jest-environment node */

import homeSections from "@core/utils/homeSections";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { parseSections, seenCatalogs } from "@ext/workspace/layout/parseSections";
import { type WorkspaceLayoutItem, WorkspaceView } from "@ext/workspace/WorkspaceConfig";
import { buildState } from "./homeLayoutBuilders";
import { type HomeSections, UNCATEGORIZED_ID } from "./homeLayoutTypes";
import { mergeLayoutItems } from "./mergeSections";
import { convertSectionToFolder, deleteGroup } from "./sectionMutations";
import { layoutItemId } from "./workspaceLayout";

jest.mock("@ext/localization/locale/translate", () => jest.fn((key: string) => key));

const link = (name: string): CatalogLink => ({ name, group: "", title: name }) as CatalogLink;
const catalog = (name: string): WorkspaceLayoutItem => ({ type: "catalog", name });
const widget = (id: string): WorkspaceLayoutItem =>
	({
		type: "widget",
		id,
		widget: "content",
		w: 1,
		h: 2,
		props: { title: id },
	}) as unknown as WorkspaceLayoutItem;
const section = (id: string, items: WorkspaceLayoutItem[], view = WorkspaceView.section): WorkspaceLayoutItem => ({
	type: "section",
	id,
	title: id,
	view,
	items,
});

/** The real save path: layout → tree → screen state → layout, merged over what the config already holds. */
const roundTrip = (layout: WorkspaceLayoutItem[], names: string[]) => {
	const tree = homeSections.buildHomeLayout(names.map(link), layout);
	const state = buildState(tree);
	return mergeLayoutItems(layout, parseSections(state.sections), seenCatalogs(state.sections));
};

describe("stage 1 · widgets survive read and save", () => {
	test("[catalog a, widget w1, section s [widget w2, catalog b]] comes back unchanged", () => {
		// sections come first on the screen, so the saved order is sections, then the uncategorized block
		const layout = [section("s", [widget("w2"), catalog("b")]), catalog("a"), widget("w1")];

		expect(roundTrip(layout, ["a", "b"])).toEqual(layout);
	});

	test("buildHomeLayout does not throw on a widget and keeps section s with catalogs a and b", () => {
		const layout = [catalog("a"), widget("w1"), section("s", [widget("w2"), catalog("b")])];

		const root = homeSections.buildHomeLayout([link("a"), link("b")], layout);

		expect(root.catalogLinks.map((l) => l.name)).toEqual(["a"]);
		expect(root.sections.s.catalogLinks.map((l) => l.name)).toEqual(["b"]);
	});

	test("a section holding only widgets stays on the home page and survives the save", () => {
		const layout = [section("only-widgets", [widget("w1")]), catalog("a")];

		const root = homeSections.buildHomeLayout([link("a")], layout);

		expect(Object.keys(root.sections)).toEqual(["only-widgets"]);
		expect(roundTrip(layout, ["a"])).toEqual(layout);
	});

	test("a widget keeps its place between catalogs in the screen state", () => {
		const layout = [catalog("a"), widget("w1"), catalog("b")];

		const uncategorized = buildState(homeSections.buildHomeLayout([link("a"), link("b")], layout)).sections.find(
			(s) => s.id === UNCATEGORIZED_ID,
		);

		expect(uncategorized?.items.map((item) => item.type)).toEqual(["catalog", "widget", "catalog"]);
	});

	test("a widget of a kind this client does not know stays off the screen", () => {
		const stale = {
			...widget("old"),
			widget: "embed",
			props: { title: "", url: "" },
		} as unknown as WorkspaceLayoutItem;
		const layout = [catalog("a"), stale, widget("w1")];

		const uncategorized = buildState(homeSections.buildHomeLayout([link("a")], layout)).sections.find(
			(s) => s.id === UNCATEGORIZED_ID,
		);

		expect(uncategorized?.items.map((item) => item.type)).toEqual(["catalog", "widget"]);
		expect(uncategorized?.items[1]).toMatchObject({ id: "w1" });
	});

	test("seenCatalogs does not throw on a widget and does not report it as a catalog", () => {
		const sections = [{ id: UNCATEGORIZED_ID, items: [{ type: "catalog", name: "a" }, widget("w1")] }];

		expect(seenCatalogs(sections as unknown as HomeSections)).toEqual(["a"]);
	});
});

describe("stage 1 · layoutItemId", () => {
	test("keeps widget ids in their own namespace, apart from sections", () => {
		expect(layoutItemId(widget("x"))).toBe("widget:x");
		expect(layoutItemId(section("x", []))).toBe("section:x");
		expect(layoutItemId(catalog("x"))).toBe("catalog:x");
	});
});

describe("stage 1 · mergeLayoutItems and widgets", () => {
	test("a widget the user deleted is not brought back", () => {
		expect(
			mergeLayoutItems([catalog("a"), widget("w1"), catalog("b")], [catalog("a"), catalog("b")], ["a", "b"]),
		).toEqual([catalog("a"), catalog("b")]);
	});

	test("a catalog hidden from the user is still restored next to a widget", () => {
		expect(
			mergeLayoutItems([catalog("a"), catalog("hidden"), widget("w1")], [catalog("a"), widget("w1")], ["a"]),
		).toEqual([catalog("a"), catalog("hidden"), widget("w1")]);
	});

	test("a widget with the same raw id as a section stays apart from it and the hidden catalog is kept", () => {
		const previous = [section("x", [catalog("hidden")])];

		expect(mergeLayoutItems(previous, [widget("x")], [])).toEqual([...previous, widget("x")]);
	});
});

describe("stage 1 · section mutations with widgets", () => {
	const sections = (): HomeSections =>
		[
			{
				id: "docs",
				title: "Docs",
				items: [
					{ type: "catalog", name: "a" },
					widget("w1"),
					{ type: "folder", id: "f", title: "F", items: ["x"] },
				],
			},
			{ id: UNCATEGORIZED_ID, items: [] },
		] as unknown as HomeSections;

	test("convertSectionToFolder moves widgets to uncategorized next to the nested folders", () => {
		const result = convertSectionToFolder(sections(), "docs");
		const uncategorized = result.find((s) => s.id === UNCATEGORIZED_ID);

		expect(uncategorized?.items.map((item) => (item.type === "folder" ? `folder:${item.id}` : item.type))).toEqual(
			expect.arrayContaining(["widget", "folder:f"]),
		);
		expect(uncategorized?.items.filter((item) => item.type === "folder")).toHaveLength(2);
	});

	test("convertSectionToFolder keeps only catalogs inside the new folder", () => {
		const result = convertSectionToFolder(sections(), "docs");
		const created = result
			.find((s) => s.id === UNCATEGORIZED_ID)
			?.items.find((item) => item.type === "folder" && item.title === "Docs");

		expect(created).toMatchObject({ items: ["a"] });
	});

	test("deleteGroup moves a widget to uncategorized", () => {
		const result = deleteGroup(sections(), "docs");

		expect(result.map((s) => s.id)).toEqual([UNCATEGORIZED_ID]);
		expect(result[0].items.map((item) => item.type)).toEqual(["catalog", "widget", "folder"]);
	});
});
