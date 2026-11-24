import { CARD_SIZE, gridPlacements } from "../utils/gridSize";
import type { HomeItem, HomeSections } from "../utils/homeLayoutTypes";
import { itemMatches } from "../utils/sectionHelpers";
import { holeArea } from "../utils/widgetMutations";
import { MAX_WIDGET_H } from "../utils/widgetSizes";
import type { GridMetrics } from "../widgets/gridMetrics";
import { type ItemKind, toHomeItemKind } from "./ids";

export type SectionGrid = { left: number; top: number; height: number };

export type Screen = {
	grids: ReadonlyMap<string, SectionGrid>;
	metrics: GridMetrics;
	isDrawn: (item: HomeItem) => boolean;
};

export type DraggedItem = { kind: ItemKind; id: string };

export type DropPlan = { type: "stay" } | { type: "insert"; sectionId: string; index: number };

type Point = { x: number; y: number };

type Candidate = { plan: DropPlan; distance: number; holes: () => number };

const STAY: DropPlan = { type: "stay" };

const planKey = (plan: DropPlan) => (plan.type === "stay" ? "stay" : `${plan.sectionId}:${plan.index}`);

export const isSamePlan = (a: DropPlan, b: DropPlan) => planKey(a) === planKey(b);

const holds = (item: HomeItem, dragged: DraggedItem) => itemMatches(item, toHomeItemKind(dragged.kind), dragged.id);

export const findDraggedSection = (sections: HomeSections, dragged: DraggedItem) =>
	sections.find((section) => section.items.some((item) => holds(item, dragged)));

const gridHeight = (items: HomeItem[], { cols, rowHeight, gap }: GridMetrics) => {
	const rows = items.length ? Math.max(...gridPlacements(items, cols).map(({ row, h }) => row + h - 1)) : CARD_SIZE.h;
	return rows * rowHeight + (rows - 1) * gap;
};

const takeOut = (sections: HomeSections, dragged: DraggedItem) => {
	const source = findDraggedSection(sections, dragged);
	if (!source) return null;
	const index = source.items.findIndex((item) => holds(item, dragged));
	return { source, taken: source.items[index], rest: source.items.filter((_, position) => position !== index) };
};

const currentPlace = (items: HomeItem[], dragged: DraggedItem, cols: number) =>
	gridPlacements(items, cols)[items.findIndex((item) => holds(item, dragged))];

const lazy = (compute: () => number) => {
	let value: number | undefined;
	return () => {
		value ??= compute();
		return value;
	};
};

const nearest = (candidates: Candidate[]) =>
	candidates.reduce((best, candidate) => {
		if (candidate.distance !== best.distance) return candidate.distance < best.distance ? candidate : best;
		return candidate.holes() < best.holes() ? candidate : best;
	});

/** Depends only on the other items and the box, so a still pointer never flips the layout. */
export const planDrop = (
	sections: HomeSections,
	dragged: DraggedItem,
	box: Point,
	{ grids, metrics, isDrawn }: Screen,
): DropPlan => {
	const found = takeOut(sections, dragged);
	const sourceGrid = found && grids.get(found.source.id);
	if (!found || !sourceGrid) return STAY;

	const { source, rest, taken } = found;
	const { cols } = metrics;
	const drawn = (items: HomeItem[]) => items.filter(isDrawn);
	const colPitch = metrics.colWidth + metrics.gap;
	const rowPitch = metrics.rowHeight + metrics.gap;
	// counted in grid cells, not pixels: in pixels a place two rows up would beat the next column of the row the box is in
	const distanceAt = (origin: { left: number; top: number }, col: number, row: number) => {
		const cells = Math.hypot(
			(origin.left + (col - 1) * colPitch - box.x) / colPitch,
			(origin.top + (row - 1) * rowPitch - box.y) / rowPitch,
		);
		return Math.round(cells * 100) / 100;
	};

	// sections below the source are measured while the item still stretches it; it would leave this much space
	const sourceShrink = sourceGrid.height - gridHeight(drawn(rest), metrics);
	const here = currentPlace(drawn(source.items), dragged, cols);
	const candidates: Candidate[] = [
		{
			plan: STAY,
			distance: distanceAt(sourceGrid, here.col, here.row),
			holes: lazy(() => holeArea(drawn(source.items), cols)),
		},
	];

	for (const section of sections) {
		const grid = grids.get(section.id);
		if (!grid) continue;
		const origin = { left: grid.left, top: grid.top > sourceGrid.top ? grid.top - sourceShrink : grid.top };
		const base = section === source ? rest : section.items;
		const shown = drawn(base);
		const placements = gridPlacements(shown, cols);
		const targetRow = Math.max(1, Math.min((box.y - origin.top) / rowPitch + 1, placements.at(-1)?.row ?? 1));
		const indexInBase = (position: number) =>
			position < shown.length ? base.indexOf(shown[position]) : base.length;

		for (let position = 0; position <= shown.length; position++) {
			const nearby = placements[Math.min(position, placements.length - 1)];
			if (nearby && Math.abs(nearby.row - targetRow) > MAX_WIDGET_H + 2) continue;
			const items = [...shown.slice(0, position), taken, ...shown.slice(position)];
			const { col, row } = gridPlacements(items, cols)[position];
			candidates.push({
				plan: { type: "insert", sectionId: section.id, index: indexInBase(position) },
				distance: distanceAt(origin, col, row),
				holes: lazy(() => holeArea(items, cols)),
			});
		}
	}

	return nearest(candidates).plan;
};

export const applyDrop = (sections: HomeSections, dragged: DraggedItem, plan: DropPlan): HomeSections => {
	if (plan.type === "stay") return sections;
	const found = takeOut(sections, dragged);
	const target = sections.find((section) => section.id === plan.sectionId);
	if (!found || !target) return sections;

	const { source, rest, taken } = found;
	const base = target === source ? rest : target.items;
	const filled = [...base.slice(0, plan.index), taken, ...base.slice(plan.index)];

	return sections.map((section) => {
		if (section === target) return { ...section, items: filled };
		return section === source ? { ...section, items: rest } : section;
	});
};
