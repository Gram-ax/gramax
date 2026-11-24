/** @jest-environment node */
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { CARD_SIZE, effectiveSize, gridPlacements } from "./gridSize";
import { type HomeItem, isDrawnItem } from "./homeLayoutTypes";

const catalog = (name: string): HomeItem => ({ type: "catalog", name });
const widget = (id: string, w: number, h: number) =>
	({ type: "widget", id, widget: "html", w, h, props: {} }) as unknown as HomeItem;

describe("gridSize", () => {
	test("a catalog and a folder are one card", () => {
		const folder: HomeItem = { type: "folder", id: "f", title: "F", items: [] };

		expect([catalog("a"), folder].map((item) => effectiveSize(item, 4))).toEqual([CARD_SIZE, CARD_SIZE]);
	});

	test("a widget is cut to the grid width", () => {
		expect(effectiveSize(widget("w", 4, 3), 2)).toEqual({ w: 2, h: 3 });
	});

	test("gridPlacements lays items out like the grid's row auto-placement without dense", () => {
		const placements = gridPlacements([catalog("a"), widget("w", 2, 2), catalog("b"), catalog("c")], 4);

		expect(placements.map(({ col, row }) => [col, row])).toEqual([
			[1, 1],
			[2, 1],
			[4, 1],
			[1, 3],
		]);
	});
});

describe("isDrawnItem", () => {
	const links = { a: {} } as unknown as Record<string, CatalogLink>;

	test("a catalog is drawn only when it has a link; anything else always is", () => {
		expect(isDrawnItem(catalog("a"), links)).toBe(true);
		expect(isDrawnItem(catalog("gone"), links)).toBe(false);
		expect(isDrawnItem(widget("w", 1, 2), links)).toBe(true);
	});
});
