/** @jest-environment node */
import type { HomeItem, HomeSections } from "../utils/homeLayoutTypes";
import { holeArea } from "../utils/widgetMutations";
import { applyDrop, type DraggedItem, planDrop, type SectionGrid } from "./dropPlan";

// 4 columns 100 px wide, half rows 45 px tall, 10 px gaps: a catalog is 100 × 100, a place is 110 px apart
const METRICS = { cols: 4, colWidth: 100, rowHeight: 45, gap: 10 };
const placeAt = (col: number, row: number, top = 0) => ({ x: (col - 1) * 110, y: top + (row - 1) * 55 });

const catalog = (name: string): HomeItem => ({ type: "catalog", name });
const widget = (id: string, w: number, h: number, kind = "html") =>
	({ type: "widget", id, widget: kind, w, h, props: {} }) as unknown as HomeItem;

const asWidget = (id: string): DraggedItem => ({ kind: "widget", id });
const asCatalog = (name: string): DraggedItem => ({ kind: "card", id: name });

const shape = (items: HomeItem[]) => items.map((item) => (item.type === "catalog" ? item.name : item.id));

const screen = (grids: [string, SectionGrid][], isDrawn = (_: HomeItem) => true) => ({
	grids: new Map(grids),
	metrics: METRICS,
	isDrawn,
});

const drop = (
	sections: HomeSections,
	dragged: DraggedItem,
	box: { x: number; y: number },
	on: ReturnType<typeof screen>,
) => {
	const plan = planDrop(sections, dragged, box, on);
	return { plan, sections: applyDrop(sections, dragged, plan) };
};

describe("planDrop inside a section", () => {
	const sections: HomeSections = [
		{ id: "s", items: [catalog("a"), catalog("b"), catalog("c"), catalog("d"), widget("w", 2, 2), catalog("e")] },
	];
	const on = screen([["s", { left: 0, top: 0, height: 210 }]]);

	test("the widget stays while its box is over its own place", () => {
		expect(planDrop(sections, asWidget("w"), { x: 12, y: 120 }, on)).toEqual({ type: "stay" });
	});

	test("the widget takes the place under its box and the catalogs make room", () => {
		const result = drop(sections, asWidget("w"), placeAt(2, 1), on);

		expect(shape(result.sections[0].items)).toEqual(["a", "w", "b", "c", "d", "e"]);
	});

	test("a two-column widget over the last column takes the last two columns instead of wrapping", () => {
		const result = drop(sections, asWidget("w"), placeAt(4, 1), on);

		expect(shape(result.sections[0].items)).toEqual(["a", "b", "w", "c", "d", "e"]);
		expect(holeArea(result.sections[0].items, METRICS.cols)).toBe(0);
	});

	test("the plan for the new layout is to stay, so a still box never flips the grid back", () => {
		const moved = drop(sections, asWidget("w"), placeAt(2, 1), on).sections;

		expect(planDrop(moved, asWidget("w"), placeAt(2, 1), on)).toEqual({ type: "stay" });
	});

	test("a catalog passes a widget, and the widget makes room", () => {
		const result = drop(sections, asCatalog("e"), placeAt(1, 3), on);

		expect(shape(result.sections[0].items)).toEqual(["a", "b", "c", "d", "e", "w"]);
	});
});

test("a widget dropped into a hole before the last item fills it", () => {
	// a b c fill the first row, the 2 × 2 does not fit into column 4 and leaves it empty
	const sections: HomeSections = [
		{
			id: "s",
			items: [catalog("a"), catalog("b"), catalog("c"), widget("w", 2, 2), catalog("d"), widget("x", 1, 2)],
		},
	];

	const result = drop(sections, asWidget("x"), placeAt(4, 1), screen([["s", { left: 0, top: 0, height: 210 }]]));

	expect(shape(result.sections[0].items)).toEqual(["a", "b", "c", "x", "w", "d"]);
	expect(holeArea(result.sections[0].items, METRICS.cols)).toBe(0);
});

test("a catalog dropped on the empty end of a section goes after the last item", () => {
	// three links, the catalog, a full-width announcement, then a link and a catalog: columns 3 and 4 of the last row are empty
	const sections: HomeSections = [
		{
			id: "s",
			items: [
				widget("l1", 1, 2, "content"),
				widget("l2", 1, 2, "content"),
				widget("l3", 1, 2, "content"),
				catalog("ics"),
				widget("note", 4, 1, "content"),
				widget("l4", 1, 2, "content"),
				catalog("x"),
			],
		},
	];

	const result = drop(sections, asCatalog("ics"), placeAt(4, 4), screen([["s", { left: 0, top: 0, height: 265 }]]));

	expect(shape(result.sections[0].items)).toEqual(["l1", "l2", "l3", "note", "l4", "x", "ics"]);
});

test("on a real-sized grid a catalog carried down to an empty row end goes there, not back to its nearer old place", () => {
	// lg grid: columns 263 px wide and half rows 58 px tall, 16 px gaps; the old place is fewer pixels away than the new one
	const metrics = { cols: 4, colWidth: 263, rowHeight: 58, gap: 16 };
	const sections: HomeSections = [
		{
			id: "s",
			items: [
				widget("l1", 1, 2, "content"),
				widget("l2", 1, 2, "content"),
				widget("l3", 1, 2, "content"),
				catalog("ics"),
				widget("note", 4, 1, "content"),
				widget("l4", 1, 2, "content"),
				catalog("x"),
			],
		},
	];
	const on = { grids: new Map([["s", { left: 0, top: 0, height: 369 }]]), metrics, isDrawn: () => true };

	// column 4, half row 4: the empty end of the last row
	const plan = planDrop(sections, asCatalog("ics"), { x: 3 * 279, y: 3 * 74 }, on);

	expect(shape(applyDrop(sections, asCatalog("ics"), plan)[0].items)).toEqual([
		"l1",
		"l2",
		"l3",
		"note",
		"l4",
		"x",
		"ics",
	]);
});

test("a catalog without a link is not drawn, so it takes no place", () => {
	const sections: HomeSections = [{ id: "s", items: [catalog("a"), catalog("gone"), catalog("b"), catalog("c")] }];
	const on = screen(
		[["s", { left: 0, top: 0, height: 100 }]],
		(item) => item.type !== "catalog" || item.name !== "gone",
	);

	const result = drop(sections, asCatalog("c"), placeAt(2, 1), on);

	expect(shape(result.sections[0].items)).toEqual(["a", "gone", "c", "b"]);
});

describe("planDrop across sections", () => {
	// the full-width widget makes the first section 210 px tall; without it the section is one row, 100 px
	const sections: HomeSections = [
		{ id: "top", items: [catalog("a"), widget("w", 4, 2)] },
		{ id: "bottom", items: [catalog("b"), catalog("c")] },
	];
	const before = screen([
		["top", { left: 0, top: 0, height: 210 }],
		["bottom", { left: 0, top: 250, height: 100 }],
	]);

	test("the widget lands where its box is once the section it leaves has shrunk", () => {
		const result = drop(sections, asWidget("w"), { x: 0, y: 250 }, before);

		expect(result.plan).toEqual({ type: "insert", sectionId: "bottom", index: 2 });
		expect(result.sections.map((section) => shape(section.items))).toEqual([["a"], ["b", "c", "w"]]);
	});

	test("after the move the same box keeps the widget where it is", () => {
		const moved = drop(sections, asWidget("w"), { x: 0, y: 250 }, before).sections;
		const after = screen([
			["top", { left: 0, top: 0, height: 100 }],
			["bottom", { left: 0, top: 140, height: 210 }],
		]);

		expect(planDrop(moved, asWidget("w"), { x: 0, y: 250 }, after)).toEqual({ type: "stay" });
	});

	test("a catalog moves into an empty section", () => {
		const withEmpty: HomeSections = [
			{ id: "top", items: [catalog("a"), catalog("b")] },
			{ id: "empty", items: [] },
		];
		const on = screen([
			["top", { left: 0, top: 0, height: 100 }],
			["empty", { left: 0, top: 140, height: 100 }],
		]);

		const result = drop(withEmpty, asCatalog("b"), { x: 0, y: 140 }, on);

		expect(result.sections.map((section) => shape(section.items))).toEqual([["a"], ["b"]]);
	});
});
