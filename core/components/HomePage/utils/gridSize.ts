import { placeItems } from "./freeCells";
import type { HomeItem } from "./homeLayoutTypes";

export type GridSize = { w: number; h: number };

export const NARROW_GRID_COLUMNS = 2;
export { MAX_WIDGET_W as WIDE_GRID_COLUMNS } from "@ext/workspace/layout/widgetSizes";

/** A catalog and a folder take one column and two half-rows; so does the box of an empty section. */
export const CARD_SIZE: GridSize = { w: 1, h: 2 };

export const effectiveSize = (item: HomeItem, cols: number): GridSize => {
	if (item.type !== "widget") return CARD_SIZE;
	return { w: Math.min(item.w, cols), h: item.h };
};

/** The place of each item, the way the section grid draws it. */
export const gridPlacements = (items: HomeItem[], cols: number) =>
	placeItems(
		items.map((item) => effectiveSize(item, cols)),
		cols,
	);
