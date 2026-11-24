/** @jest-environment node */
import type { HomeItem, HomeSections } from "./homeLayoutTypes";
import { resizeWidget, updateWidgetProps } from "./widgetMutations";

const catalog = (name: string): HomeItem => ({ type: "catalog", name });
const widget = (id: string, w: number, h = 2) =>
	({ type: "widget", id, widget: "html", w, h, props: { html: "" } }) as unknown as HomeItem;
const names = (sections: HomeSections) =>
	sections[0].items.map((item) =>
		item.type === "widget" ? `${item.id} ${item.w}×${item.h}` : item.type === "catalog" ? item.name : item.id,
	);
const section = (items: HomeItem[]): HomeSections => [{ id: "s", items }];
const drawn = () => true;

describe("resizeWidget", () => {
	test("a widget that still fits its row keeps its place, and the items after it make room", () => {
		const sections = section([widget("w", 2), catalog("a"), catalog("b")]);

		expect(names(resizeWidget(sections, "w", [3, 2], 4, drawn))).toEqual(["w 3×2", "a", "b"]);
	});

	test("a widget in the middle grown to the full width stays in its row, and the catalog before it moves after it", () => {
		// [a][w w][b]  →  [w w w w] / [a][b]
		const sections = section([catalog("a"), widget("w", 2), catalog("b")]);

		expect(names(resizeWidget(sections, "w", [4, 2], 4, drawn))).toEqual(["w 4×2", "a", "b"]);
	});

	test("only as many items as needed move after the widget", () => {
		// [a][b][w w]  →  [a][w w w] / [b]
		const sections = section([catalog("a"), catalog("b"), widget("w", 2)]);

		expect(names(resizeWidget(sections, "w", [3, 2], 4, drawn))).toEqual(["a", "w 3×2", "b"]);
	});

	test("items of the rows above stay where they are", () => {
		const sections = section([
			catalog("a"),
			catalog("b"),
			catalog("c"),
			catalog("d"),
			catalog("e"),
			widget("w", 1),
		]);

		expect(names(resizeWidget(sections, "w", [4, 2], 4, drawn))).toEqual(["a", "b", "c", "d", "w 4×2", "e"]);
	});

	test("a catalog without a card takes no place and keeps its neighbour", () => {
		const sections = section([catalog("a"), catalog("hidden"), widget("w", 2), catalog("b")]);
		const isDrawn = (item: HomeItem) => item.type !== "catalog" || item.name !== "hidden";

		expect(names(resizeWidget(sections, "w", [4, 2], 4, isDrawn))).toEqual(["w 4×2", "a", "hidden", "b"]);
	});

	test("height changes in place", () => {
		const sections = section([catalog("a"), widget("w", 1, 2)]);

		expect(names(resizeWidget(sections, "w", [1, 1], 4, drawn))).toEqual(["a", "w 1×1"]);
	});
});

describe("updateWidgetProps", () => {
	test("checks the stored kind before applying an update", () => {
		const sections = section([widget("w", 2)]);
		expect(
			updateWidgetProps(sections, "w", { widget: "content", props: { document: { type: "doc", content: [] } } }),
		).toEqual(sections);
		expect(
			updateWidgetProps(sections, "w", { widget: "html", props: { html: "<p>new</p>" } })[0].items[0],
		).toMatchObject({ props: { html: "<p>new</p>" } });
	});
});

// Checked by tsc, never executed: properties from another kind cannot cross the update boundary.
const checkUpdateTypes = () => {
	// @ts-expect-error image props cannot update an HTML widget
	updateWidgetProps([], "w", { widget: "html", props: { file: "image.png" } });
	// @ts-expect-error HTML props cannot update a text block
	updateWidgetProps([], "w", { widget: "content", props: { html: "" } });
};
void checkUpdateTypes;
