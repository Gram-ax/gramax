import type { MosaicRect } from "@ext/markdown/elements/gallery/logic/layoutMosaic";

export type MosaicRegion =
	| { kind: "item"; index: number }
	| { kind: "rows"; children: MosaicRegion[] }
	| { kind: "columns"; children: MosaicRegion[]; shares: number[] };

type Axis = { start: (rect: MosaicRect) => number; size: (rect: MosaicRect) => number };

const HORIZONTAL: Axis = { start: (rect) => rect.y, size: (rect) => rect.height };
const VERTICAL: Axis = { start: (rect) => rect.x, size: (rect) => rect.width };

const splitAlong = (indices: number[], rects: MosaicRect[], axis: Axis) => {
	const sorted = [...indices].sort((a, b) => axis.start(rects[a]) - axis.start(rects[b]));
	const groups: number[][] = [];
	let groupEnd = Number.NEGATIVE_INFINITY;

	for (const index of sorted) {
		const rect = rects[index];
		if (axis.start(rect) >= groupEnd) groups.push([]);
		groups[groups.length - 1].push(index);
		groupEnd = Math.max(groupEnd, axis.start(rect) + axis.size(rect));
	}
	return groups.map((group) => group.sort((a, b) => a - b));
};

const extent = (indices: number[], rects: MosaicRect[]) => {
	const left = Math.min(...indices.map((index) => rects[index].x));
	const right = Math.max(...indices.map((index) => rects[index].x + rects[index].width));
	return right - left;
};

const buildRegion = (indices: number[], rects: MosaicRect[]): MosaicRegion => {
	if (indices.length === 1) return { kind: "item", index: indices[0] };

	const rows = splitAlong(indices, rects, HORIZONTAL);
	if (rows.length > 1) return { kind: "rows", children: rows.map((row) => buildRegion(row, rects)) };

	const columns = splitAlong(indices, rects, VERTICAL);
	if (columns.length === 1) return { kind: "rows", children: indices.map((index) => ({ kind: "item", index })) };

	const widths = columns.map((column) => extent(column, rects));
	const total = widths.reduce((sum, width) => sum + width, 0);
	return {
		kind: "columns",
		children: columns.map((column) => buildRegion(column, rects)),
		shares: widths.map((width) => width / total),
	};
};

const getMosaicRegions = (rects: MosaicRect[]): MosaicRegion =>
	buildRegion(
		rects.map((_, index) => index),
		rects,
	);

export default getMosaicRegions;
