import { CYLINDER_CAP, EDGE, LABEL, QUESTION } from "./tokens";

export type Point = readonly [number, number];

export interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}

export type ArrowHeadKind = "chevron" | "filled" | "cross" | "circle";

const HEADS: Record<ArrowHeadKind, { d: string; filled: boolean }> = {
	chevron: { d: "M.5 .5L4.5 4.5L.5 8.5", filled: false },
	filled: { d: "M0 0L5 4.5L0 9z", filled: true },
	cross: { d: "M-2.5 1L4.5 8M-2.5 8L4.5 1", filled: false },
	circle: { d: "M4.5 4.5a4 4 0 1 1-8 0a4 4 0 1 1 8 0", filled: false },
};

export const HEAD_TIP = 4.5;

// The room a head takes at the end of its line: from its base past the tip by half a stroke, and across.
export const HEAD_SIZE = { length: HEAD_TIP + 0.5, width: 2 * HEAD_TIP };

export const arrowHead = (kind: ArrowHeadKind) => HEADS[kind];

export const roundedPath = (points: readonly Point[], arc = EDGE.arc) => {
	if (points.length < 2) return "";
	const [first, ...rest] = points;
	let d = `M${first[0]} ${first[1]}`;
	for (let i = 0; i < rest.length - 1; i++) {
		const [px, py] = points[i];
		const [cx, cy] = rest[i];
		const [nx, ny] = rest[i + 1];
		const inLength = Math.hypot(cx - px, cy - py);
		const outLength = Math.hypot(nx - cx, ny - cy);
		const r = Math.min(arc, inLength / 2, outLength / 2);
		if (!r) {
			d += ` L${cx} ${cy}`;
			continue;
		}
		const ax = cx - ((cx - px) / inLength) * r;
		const ay = cy - ((cy - py) / inLength) * r;
		const bx = cx + ((nx - cx) / outLength) * r;
		const by = cy + ((ny - cy) / outLength) * r;
		d += ` L${ax} ${ay} Q${cx} ${cy} ${bx} ${by}`;
	}
	const [lx, ly] = rest[rest.length - 1];
	return `${d} L${lx} ${ly}`;
};

export const labelRadius = (height: number) => Math.min(height / 2, LABEL.radius);

// The points stand half the height out on either side, so the slanted sides go one across for one along.
export const questionPath = ({ x, y, width, height }: Box) => {
	const slant = height / 2;
	const [middle, right, bottom] = [y + height / 2, x + width, y + height];
	const outline: Point[] = [
		[x + width / 2, y],
		[right - slant, y],
		[right, middle],
		[right - slant, bottom],
		[x + slant, bottom],
		[x, middle],
		[x + slant, y],
		[x + width / 2, y],
	];
	return `${roundedPath(outline, QUESTION.radius)}Z`;
};

export const cylinderPaths = ({ x, y, width, height }: Box) => {
	const rx = width / 2;
	const right = x + width;
	const bottom = y + height;
	return {
		body: `M${x} ${y + CYLINDER_CAP}A${rx} ${CYLINDER_CAP} 0 0 1 ${right} ${y + CYLINDER_CAP}V${bottom - CYLINDER_CAP}A${rx} ${CYLINDER_CAP} 0 0 1 ${x} ${bottom - CYLINDER_CAP}Z`,
		rim: `M${x} ${y + CYLINDER_CAP}A${rx} ${CYLINDER_CAP} 0 0 0 ${right} ${y + CYLINDER_CAP}`,
	};
};
