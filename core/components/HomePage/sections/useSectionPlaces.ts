import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { type CSSProperties, useMemo } from "react";
import { gridPlacements } from "../utils/gridSize";
import { type HomeItem, isDrawnItem } from "../utils/homeLayoutTypes";
import { useHomeGridColumns } from "../widgets/useHomeGridColumns";

export type PlacedItem = { item: HomeItem; place: CSSProperties };

/**
 * The drawn items of a section, each with its place written out as `grid-column` / `grid-row`. The grid draws
 * exactly the places `planDrop` plans against, instead of leaving them to the browser's auto-placement.
 */
export const useSectionPlaces = (items: HomeItem[], linkByName: Record<string, CatalogLink>): PlacedItem[] => {
	const { cols } = useHomeGridColumns();
	return useMemo(() => {
		const drawn = items.filter((item) => isDrawnItem(item, linkByName));
		return gridPlacements(drawn, cols).map(({ col, row, w, h }, index) => ({
			item: drawn[index],
			place: { gridColumn: `${col} / span ${w}`, gridRow: `${row} / span ${h}` },
		}));
	}, [items, linkByName, cols]);
};
