import type { GraphEdge } from "dagre";
import { HEAD_SIZE } from "../../kit/geometry";
import { labelSize, lineWidth, runFont } from "../../kit/Label";
import type { MeasureText } from "../../kit/measureText";
import { LANE_OUTSET, LANE_STEP, LOOP_SPREAD } from "../../kit/routing";
import {
	CYLINDER_CAP,
	type DiagramFont,
	DOUBLE_CIRCLE_GAP,
	EDGE,
	FONTS as KIT_FONTS,
	LINE_HEIGHT as KIT_LINE_HEIGHT,
	NODE,
	QUESTION,
	SUBROUTINE_BAR,
	TITLE_BAND,
	type Tone,
	WRAP_WIDTH,
} from "../../kit/tokens";
import type {
	FlowchartCluster,
	FlowchartEdge,
	FlowchartEnd,
	FlowchartLine,
	FlowchartModel,
	FlowchartPaint,
	FlowchartRun,
	FlowchartShape,
	FlowchartStroke,
} from "./getFlowchartModel";

type Dagre = typeof import("dagre");

export type Point = [number, number];

// The kit's fonts, by what the text is in a flowchart: a question is drawn small, a subgraph's title as a group's.
export const FONTS = {
	node: KIT_FONTS.node,
	question: KIT_FONTS.label,
	label: KIT_FONTS.label,
	title: KIT_FONTS.title,
	cluster: KIT_FONTS.group,
} satisfies Record<string, DiagramFont>;

export const LINE_HEIGHT = {
	node: KIT_LINE_HEIGHT.node,
	question: KIT_LINE_HEIGHT.label,
	label: KIT_LINE_HEIGHT.label,
	cluster: KIT_LINE_HEIGHT.label,
};
const WRAP = {
	node: WRAP_WIDTH.node,
	question: WRAP_WIDTH.label,
	label: WRAP_WIDTH.label,
	cluster: Number.POSITIVE_INFINITY,
};
export const MARGIN = 6;
// A subgraph's frame stands 20 px round what it holds, and higher above it by the band of its title.
export const CLUSTER_PADDING = 20;
export const CLUSTER_TITLE_ROOM = 36;

const RANK_GAP = 40;
const NODE_GAP = 28;
const EDGE_GAP = 12;
const LABEL_ROOM = 16;
const TURN_INSET = 6;
const LOOP_STEP = 8;
const OUTER_GAP = 14;
const TRACK_GAP = 12;
const PORT_GAP = 10;
const PORT_INSET = 6;
const LABEL_GAP = 12;

interface Zone {
	lo: number;
	hi: number;
}

// A lane of a line back round the chart: where it runs across the flow, the stretch along the flow it spans, half
// its label across the flow, how far out it stands, and the stretch its label takes along the flow.
interface Lane extends Zone {
	side: Side;
	cross: number;
	half: number;
	reach: number;
	label?: Zone;
}

// The turns of one zone: routing runs twice, the first pass reads them and the second puts each on its track.
interface Net {
	zone: number;
	entries: number[];
	exits: number[];
}

interface Turn {
	zone?: number;
	trial?: boolean;
	// The lines of a side too short for their ends turn together, as one trunk.
	trunkFrom?: boolean;
	trunkTo?: boolean;
}

type Channels = { mode: "record"; nets: Map<string, Net> } | { mode: "place"; tracks: Map<string, number> };

type TextKind = "node" | "question" | "label" | "cluster";

export interface FlowchartText {
	lines: FlowchartLine[];
	lineHeight: number;
	kind: TextKind;
}

export interface FlowchartNodeLayout {
	id: string;
	shape: FlowchartShape;
	x: number;
	y: number;
	width: number;
	height: number;
	text: FlowchartText;
	paint?: FlowchartPaint;
}

export interface FlowchartLabelLayout {
	x: number;
	y: number;
	width: number;
	height: number;
	text: FlowchartText;
}

export interface FlowchartEdgeLayout {
	id: string;
	from: string;
	to: string;
	start: FlowchartEnd;
	end: FlowchartEnd;
	stroke: FlowchartStroke;
	thick?: boolean;
	tone?: Tone;
	points: Point[];
	label?: FlowchartLabelLayout;
}

export interface FlowchartClusterLayout {
	id: string;
	paint?: FlowchartPaint;
	x: number;
	y: number;
	width: number;
	height: number;
	text: FlowchartText;
}

export interface FlowchartLayout {
	width: number;
	height: number;
	title?: { text: string; y: number };
	nodes: FlowchartNodeLayout[];
	clusters: FlowchartClusterLayout[];
	edges: FlowchartEdgeLayout[];
}

const sameStyle = (a: FlowchartRun, b: FlowchartRun) =>
	!!a.bold === !!b.bold && !!a.italic === !!b.italic && !!a.small === !!b.small;

const wrapLine = (line: FlowchartLine, font: DiagramFont, maxWidth: number, measure: MeasureText) => {
	const lines: FlowchartLine[] = [];
	let current: FlowchartRun[] = [];
	let width = 0;
	let pendingSpace = false;
	const append = (run: FlowchartRun, text: string) => {
		const last = current[current.length - 1];
		if (last && sameStyle(last, run)) last.text += text;
		else current.push({ ...run, text });
		width += measure(text, runFont(run, font));
	};
	const breakLine = () => {
		lines.push(current);
		current = [];
		width = 0;
	};
	for (const run of line) {
		for (const token of run.text.split(/(\s+)/)) {
			if (!token) continue;
			if (/^\s+$/.test(token)) {
				pendingSpace = current.length > 0;
				continue;
			}
			const spaced = pendingSpace ? ` ${token}` : token;
			pendingSpace = false;
			const wordWidth = (text: string) => measure(text, runFont(run, font));
			if (current.length && width + wordWidth(spaced) > maxWidth) breakLine();
			const text = current.length ? spaced : token;
			if (width + wordWidth(text) <= maxWidth) {
				append(run, text);
				continue;
			}
			// A word longer than the whole line is cut where the line ends.
			for (const char of text) {
				if (current.length && width + wordWidth(char) > maxWidth) breakLine();
				if (!current.length && char === " ") continue;
				append(run, char);
			}
		}
	}
	if (current.length) lines.push(current);
	return lines.length ? lines : [[]];
};

const layoutText = (label: FlowchartLine[], kind: TextKind, measure: MeasureText) => {
	const font = FONTS[kind];
	const lines = label.flatMap((line) => wrapLine(line, font, WRAP[kind], measure));
	const width = Math.max(0, ...lines.map((line) => lineWidth(line, measure, font)));
	const text: FlowchartText = { lines, lineHeight: LINE_HEIGHT[kind], kind };
	return { text, width, height: lines.length * LINE_HEIGHT[kind] };
};

// A subgraph's title is one line above its nodes: the lines of its label run on, a space apart, with their styles.
const clusterTitle = (label: FlowchartLine[], measure: MeasureText) =>
	layoutText([label.flatMap((line, index) => (index ? [{ text: " " }, ...line] : line))], "cluster", measure);

const nodeSize = (shape: FlowchartShape, textWidth: number, textHeight: number) => {
	const { x: padX, y: padY } = (shape === "diamond" ? QUESTION : NODE).padding;
	const width = textWidth + 2 * padX;
	const height = textHeight + 2 * padY;
	switch (shape) {
		case "subroutine":
			return { width: width + 2 * SUBROUTINE_BAR, height };
		case "stadium":
		case "hexagon":
		case "odd":
			return { width: width + height / 2, height };
		case "lean_right":
		case "lean_left":
		case "trapezoid":
		case "inv_trapezoid":
			return { width: width + height, height };
		case "cylinder":
			return { width, height: height + 2 * CYLINDER_CAP };
		case "circle":
		case "doublecircle": {
			const size = Math.max(width, height) + (shape === "doublecircle" ? 2 * DOUBLE_CIRCLE_GAP : 0);
			return { width: size, height: size };
		}
		default:
			return { width, height };
	}
};

// Routing runs in TB or LR axes: `main` goes along the flow, `cross` across it.
const createAxes = (horizontal: boolean) => ({
	main: (point: { x: number; y: number }) => (horizontal ? point.x : point.y),
	cross: (point: { x: number; y: number }) => (horizontal ? point.y : point.x),
	mainSize: (node: FlowchartNodeLayout) => (horizontal ? node.width : node.height),
	crossSize: (node: FlowchartNodeLayout) => (horizontal ? node.height : node.width),
	point: (main: number, cross: number): Point => (horizontal ? [main, cross] : [cross, main]),
	crossOf: (box: { width: number; height: number }) => (horizontal ? box.height : box.width),
	mainOf: (box: { width: number; height: number }) => (horizontal ? box.width : box.height),
	horizontal,
});

type Axes = ReturnType<typeof createAxes>;

const isCollinear = (a: Point, b: Point, c: Point) =>
	Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 0.5;

// dagre leaves a point on every rank a line crosses; on a straight run they are no corners.
const straighten = (points: Point[]) =>
	points
		.filter(
			(point, index) =>
				index === 0 || Math.hypot(point[0] - points[index - 1][0], point[1] - points[index - 1][1]) > 0.5,
		)
		.filter(
			(point, index, kept) =>
				index === 0 || index === kept.length - 1 || !isCollinear(kept[index - 1], point, kept[index + 1]),
		);

interface Band {
	lo: number;
	hi: number;
	nodes: FlowchartNodeLayout[];
}

type Side = -1 | 1;

interface Box {
	width: number;
	height: number;
}

// Four-sided outlines: how far each corner stands in from the box, in slants, clockwise from the top left.
export const QUADS: Partial<Record<FlowchartShape, [number, number, number, number]>> = {
	lean_right: [1, 0, 1, 0],
	lean_left: [0, 1, 0, 1],
	trapezoid: [1, 1, 0, 0],
	inv_trapezoid: [0, 0, 1, 1],
};

const arcInset = (radius: number, offset: number) => radius - Math.sqrt(Math.max(0, radius * radius - offset * offset));

// How far a node's outline, as drawn, stands in from its box on one side: the left or right side when `upright`,
// the top or bottom otherwise, at `offset` from the middle of that side (down or right is positive). A slant is
// half the height, so slanted sides go one across for two along.
const outlineInset = (node: FlowchartNodeLayout, upright: boolean, side: Side, offset: number) => {
	const { width, height, shape } = node;
	const slant = height / 2;
	const quad = QUADS[shape];
	if (shape === "circle" || shape === "doublecircle") return arcInset(width / 2, offset);
	if (upright) {
		if (shape === "stadium" || shape === "diamond") return arcInset(height / 2, offset);
		if (shape === "hexagon") return Math.abs(offset) / 2;
		if (shape === "odd") return side < 0 ? height / 4 - Math.abs(offset) / 2 : 0;
		if (!quad) return 0;
		const [atTop, atBottom] = side < 0 ? [quad[0], quad[3]] : [quad[1], quad[2]];
		return slant * (atTop + ((atBottom - atTop) * (offset + height / 2)) / height);
	}
	const beyond = (flat: number) => Math.max(0, Math.abs(offset) - flat);
	if (shape === "stadium" || shape === "diamond") return arcInset(height / 2, beyond(width / 2 - height / 2));
	if (shape === "cylinder")
		return CYLINDER_CAP - CYLINDER_CAP * Math.sqrt(Math.max(0, 1 - (offset / (width / 2)) ** 2));
	if (shape === "hexagon") return 2 * beyond(width / 2 - height / 4);
	if (!quad) return 0;
	const [atLeft, atRight] = side < 0 ? [quad[0], quad[1]] : [quad[3], quad[2]];
	return 2 * Math.max(0, -width / 2 + atLeft * slant - offset, offset - width / 2 + atRight * slant);
};

// Labels stand in the middle of a gap, in a rank of their own: a turn there would run through them, so the gap
// splits into the zones before and after the labels.
const splitByLabels = (gaps: Zone[], labels: Zone[]) =>
	gaps.flatMap((gap) => {
		const inside = labels
			.filter((label) => label.lo < gap.hi && label.hi > gap.lo)
			.sort((a, b) => a.lo - b.lo)
			.reduce<Zone[]>((merged, label) => {
				const last = merged[merged.length - 1];
				if (last && label.lo <= last.hi) last.hi = Math.max(last.hi, label.hi);
				else merged.push({ ...label });
				return merged;
			}, []);
		const zones: Zone[] = [];
		let lo = gap.lo;
		for (const label of inside) {
			if (label.lo - lo >= 2 * TURN_INSET) zones.push({ lo, hi: label.lo });
			lo = Math.max(lo, label.hi);
		}
		if (gap.hi - lo >= 2 * TURN_INSET) zones.push({ lo, hi: gap.hi });
		return zones.length ? zones : [gap];
	});

const inside = (lo: number, hi: number, value: number) => value > lo + 0.5 && value < hi - 0.5;

const spanOf = (net: Net) => {
	const all = [...net.entries, ...net.exits];
	return { lo: Math.min(...all), hi: Math.max(...all) };
};

// How many lines cross when `a` turns before `b`: b's lines coming in cross a's turn, a's lines going on cross b's.
const crossings = (a: Net, b: Net) => {
	const spanA = spanOf(a);
	const spanB = spanOf(b);
	return (
		b.entries.filter((entry) => inside(spanA.lo, spanA.hi, entry)).length +
		a.exits.filter((exit) => inside(spanB.lo, spanB.hi, exit)).length
	);
};

const overlaps = (a: Net, b: Net) => {
	const spanA = spanOf(a);
	const spanB = spanOf(b);
	return spanA.lo < spanB.hi + TRACK_GAP / 2 && spanB.lo < spanA.hi + TRACK_GAP / 2;
};

// Each net goes where it crosses least, then takes the first track after the overlapping nets before it; the tracks
// spread over the zone, up to 12 px apart.
const placeTracks = (nets: Map<string, Net>, zones: Zone[]) => {
	const tracks = new Map<string, number>();
	let need = 0;
	zones.forEach((zone, index) => {
		const own = [...nets].filter(([, net]) => net.zone === index);
		const order: [string, Net][] = [];
		for (const item of own) {
			let best = 0;
			let bestCost = Number.POSITIVE_INFINITY;
			for (let at = 0; at <= order.length; at++) {
				const cost =
					order.slice(0, at).reduce((sum, [, before]) => sum + crossings(before, item[1]), 0) +
					order.slice(at).reduce((sum, [, after]) => sum + crossings(item[1], after), 0);
				if (cost < bestCost) [best, bestCost] = [at, cost];
			}
			order.splice(best, 0, item);
		}
		const slot = new Map<string, number>();
		order.forEach(([key, net], at) => {
			const before = order.slice(0, at).filter(([, other]) => overlaps(other, net));
			slot.set(key, Math.max(-1, ...before.map(([other]) => slot.get(other))) + 1);
		});
		const count = Math.max(0, ...slot.values()) + 1;
		const inset = Math.min(TURN_INSET + 4, (zone.hi - zone.lo) / 2);
		const step = count > 1 ? Math.min(TRACK_GAP, (zone.hi - zone.lo - 2 * inset) / (count - 1)) : 0;
		need = Math.max(need, (count - 1) * TRACK_GAP + 2 * (TURN_INSET + 4) - (zone.hi - zone.lo));
		const middle = (zone.lo + zone.hi) / 2;
		for (const [key, at] of slot) tracks.set(key, middle + (at - (count - 1) / 2) * step);
	});
	return { tracks, need };
};

const createRouter = (
	nodes: FlowchartNodeLayout[],
	frames: { x: number; y: number; width: number; height: number }[],
	axes: Axes,
	flipped: boolean,
	channels: Channels,
	labels: (Box & { x: number; y: number })[],
	loops: Map<string, string[]>,
) => {
	const bandOf = new Map<FlowchartNodeLayout, Band>();
	const byRank = new Map<number, Band>();
	for (const node of nodes) {
		const rank = Math.round(axes.main(node));
		const band = byRank.get(rank) ?? { lo: Infinity, hi: -Infinity, nodes: [] };
		band.lo = Math.min(band.lo, axes.main(node) - axes.mainSize(node) / 2);
		band.hi = Math.max(band.hi, axes.main(node) + axes.mainSize(node) / 2);
		band.nodes.push(node);
		byRank.set(rank, band);
		bandOf.set(node, band);
	}
	const bands = [...byRank.values()].sort((a, b) => a.lo - b.lo);
	const nodeGaps = bands.slice(1).map((band, index) => ({ lo: bands[index].hi, hi: band.lo }));
	// A label of a line forward stands in a column of its own across the gap, at the point dagre keeps for it.
	const gaps = splitByLabels(
		nodeGaps,
		labels.map((label) => ({
			lo: axes.main(label) - axes.mainOf(label) / 2 - 2,
			hi: axes.main(label) + axes.mainOf(label) / 2 + 2,
		})),
	);
	// Lines back go round the subgraph frames and the labels of lines forward too, not through them.
	const outer = [...nodes, ...frames, ...labels];
	// A line back between two nodes goes round only what stands level with its run between them.
	const levelWith = (source: FlowchartNodeLayout, target: FlowchartNodeLayout) => {
		const lo = Math.min(...[source, target].map((node) => axes.main(node) - axes.mainSize(node) / 2));
		const hi = Math.max(...[source, target].map((node) => axes.main(node) + axes.mainSize(node) / 2));
		const level = outer.filter(
			(box) => axes.main(box) + axes.mainOf(box) / 2 > lo && axes.main(box) - axes.mainOf(box) / 2 < hi,
		);
		return {
			lo,
			hi,
			crossLo: Math.min(...level.map((box) => axes.cross(box) - axes.crossOf(box) / 2)),
			crossHi: Math.max(...level.map((box) => axes.cross(box) + axes.crossOf(box) / 2)),
		};
	};
	const lanes: Lane[] = [];
	const planned: Lane[] = [];
	const sides = new Map<string, Side>();
	const sideEnds = new Map<string, number>();

	// The node's own side across the flow, as drawn: a slanted outline is in from its box. BT turns over only the
	// flow, so left and right stay as drawn.
	// `along` is the distance from the node's middle along the flow, which BT and RL turn over.
	const crossEdge = (node: FlowchartNodeLayout, side: Side, along = 0) =>
		axes.cross(node) +
		side * (axes.crossSize(node) / 2 - outlineInset(node, !axes.horizontal, side, flipped ? -along : along));
	// BT and RL turn the flow over, so the side along it is drawn on the other side; `shift` is across the flow.
	const mainEdge = (node: FlowchartNodeLayout, side: Side, shift = 0) => {
		const drawnSide = flipped ? (-side as Side) : side;
		const inset = outlineInset(node, axes.horizontal, drawnSide, shift);
		return axes.main(node) + side * (axes.mainSize(node) / 2 - inset);
	};

	const areAdjacent = (source: FlowchartNodeLayout, target: FlowchartNodeLayout) =>
		Math.abs(bands.indexOf(bandOf.get(source)) - bands.indexOf(bandOf.get(target))) === 1;

	// Every line turns on a track of its own; `zone`, when it lies between, is where. A trial turn takes the middle
	// of its zone and holds no track: it only tells whether the way is free.
	const turnAt = (
		from: number,
		to: number,
		key: string,
		crossFrom: number,
		crossTo: number,
		{ zone, trial }: Turn,
	) => {
		const lo = Math.min(from, to);
		const hi = Math.max(from, to);
		const crossing = gaps
			.map((gap, index) => ({ index, lo: Math.max(gap.lo, lo), hi: Math.min(gap.hi, hi) }))
			.filter((gap) => gap.hi > gap.lo);
		if (!crossing.length) return (from + to) / 2;
		const gap =
			crossing.find((item) => item.index === zone) ?? (from < to ? crossing[0] : crossing[crossing.length - 1]);
		const middle = (gap.lo + gap.hi) / 2;
		const track = `${key}@${gap.index}`;
		if (trial) return middle;
		// Tracks spread over the whole zone; a turn past its own run would send the line back along the flow.
		if (channels.mode === "place") return Math.min(Math.max(channels.tracks.get(track) ?? middle, gap.lo), gap.hi);
		const net = channels.nets.get(track) ?? { zone: gap.index, entries: [], exits: [] };
		net.entries.push(crossFrom);
		net.exits.push(crossTo);
		channels.nets.set(track, net);
		return middle;
	};

	// A side is free when no other node of the rank, and no label level with the node, stands beyond it.
	const isSideFree = (node: FlowchartNodeLayout, side: Side) =>
		!bandOf.get(node).nodes.some((other) => other !== node && (axes.cross(other) - axes.cross(node)) * side > 0) &&
		!labels.some(
			(label) =>
				Math.abs(axes.main(label) - axes.main(node)) < (axes.mainOf(label) + axes.mainSize(node)) / 2 &&
				(axes.cross(label) - axes.cross(node)) * side > 0,
		);

	const gapBefore = (node: FlowchartNodeLayout) => {
		const band = bandOf.get(node);
		const index = bands.indexOf(band);
		return index > 0 ? (bands[index - 1].hi + band.lo) / 2 : band.lo - OUTER_GAP;
	};

	const gapAfter = (node: FlowchartNodeLayout) => {
		const band = bandOf.get(node);
		const index = bands.indexOf(band);
		return index < bands.length - 1 ? (band.hi + bands[index + 1].lo) / 2 : band.hi + OUTER_GAP;
	};

	const forward = (
		source: FlowchartNodeLayout,
		target: FlowchartNodeLayout,
		through: { x: number; y: number }[],
		edgeKey: string,
		[startShift, endShift]: [number, number],
		turn: Turn = {},
	) => {
		const start = axes.point(mainEdge(source, 1, startShift), axes.cross(source) + startShift);
		const end = axes.point(mainEdge(target, -1, endShift), axes.cross(target) + endShift);
		const via = [start, ...through.map((point) => axes.point(axes.main(point), axes.cross(point))), end];
		const points: Point[] = [start];
		const toAxes = ([x, y]: Point) => ({ x, y });
		for (let index = 1; index < via.length; index++) {
			const previous = toAxes(points[points.length - 1]);
			const next = toAxes(via[index]);
			if (Math.abs(axes.cross(previous) - axes.cross(next)) > 0.5) {
				const key =
					index === 1 && turn.trunkFrom
						? `from:${source.id}`
						: index === via.length - 1 && turn.trunkTo
							? `to:${target.id}`
							: `${edgeKey}:${index}`;
				const at = turnAt(
					axes.main(previous),
					axes.main(next),
					key,
					axes.cross(previous),
					axes.cross(next),
					turn,
				);
				points.push(axes.point(at, axes.cross(previous)), axes.point(at, axes.cross(next)));
			}
			points.push(via[index]);
		}
		return straighten(points);
	};

	const blockedSides = (source: FlowchartNodeLayout, target: FlowchartNodeLayout, side: Side) =>
		[source, target].filter((node) => !isSideFree(node, side)).length;

	const pickSide = (source: FlowchartNodeLayout, target: FlowchartNodeLayout): Side => {
		const before = blockedSides(source, target, -1);
		const after = blockedSides(source, target, 1);
		if (before !== after) return before < after ? -1 : 1;
		const { crossLo, crossHi } = levelWith(source, target);
		return (axes.cross(source) + axes.cross(target)) / 2 >= (crossLo + crossHi) / 2 ? 1 : -1;
	};

	// Each lane runs outside the lanes already taken beside its run, as far out as its label and theirs need: a label
	// stands in the middle of its lane and must not reach the next one.
	const laneBeside = (
		taken: Lane[],
		side: Side,
		label: Box | null,
		source: FlowchartNodeLayout,
		target: FlowchartNodeLayout,
	): Lane => {
		const half = label ? axes.crossOf(label) / 2 : 0;
		const middle = (axes.main(source) + axes.main(target)) / 2;
		const own = label && { lo: middle - axes.mainOf(label) / 2 - 4, hi: middle + axes.mainOf(label) / 2 + 4 };
		const { lo, hi, crossLo, crossHi } = levelWith(source, target);
		const bound = side < 0 ? crossLo : crossHi;
		let cross = bound + side * Math.max(LANE_OUTSET, half + 8);
		for (const other of taken) {
			if (other.side !== side || other.lo >= hi || lo >= other.hi) continue;
			// Two labels level with each other need room for both side by side, a gap apart.
			const level = own && other.label && own.lo < other.label.hi && other.label.lo < own.hi;
			const apart = Math.max(LANE_STEP, other.half + 8, half + 8, level ? other.half + half + LABEL_GAP : 0);
			cross = side * Math.max(side * cross, side * other.cross + apart);
		}
		return { side, cross, lo, hi, half, reach: Math.abs(cross - bound), ...(own && { label: own }) };
	};

	// Lines back are planned shortest first, before any is drawn. A side blocked at an end sends the line through the
	// gap there, among the lines forward turning in it: that costs more than crossing one lane that overlaps it on the
	// other side without either holding the other. With both sides alike, a line back takes the side where its lane
	// comes nearer the chart.
	const crossedOn = (side: Side, lane: Lane) =>
		planned.filter(
			(other) =>
				other.side === side &&
				other.lo < lane.hi &&
				lane.lo < other.hi &&
				!(other.lo <= lane.lo && lane.hi <= other.hi) &&
				!(lane.lo <= other.lo && other.hi <= lane.hi),
		).length;
	const planSide = (source: FlowchartNodeLayout, target: FlowchartNodeLayout, label: Box | null, key: string) => {
		const [lo, hi] = ([-1, 1] as Side[]).map((side) => laneBeside(planned, side, label, source, target));
		const cost = (lane: Lane) => 4 * blockedSides(source, target, lane.side) + 3 * crossedOn(lane.side, lane);
		const side: Side =
			cost(lo) !== cost(hi)
				? cost(lo) < cost(hi)
					? -1
					: 1
				: Math.abs(lo.reach - hi.reach) > 0.5
					? lo.reach < hi.reach
						? -1
						: 1
					: pickSide(source, target);
		planned.push(side < 0 ? lo : hi);
		sides.set(key, side);
	};
	const sideOf = (source: FlowchartNodeLayout, target: FlowchartNodeLayout, key: string) =>
		sides.get(key) ?? pickSide(source, target);

	const takeLane = (side: Side, label: Box | null, source: FlowchartNodeLayout, target: FlowchartNodeLayout) => {
		const lane = laneBeside(lanes, side, label, source, target);
		lanes.push(lane);
		return lane.cross;
	};

	// The ends of lines back on a free side of a node stand 10 px apart, each later one farther from where its line
	// comes from: a lane farther out then never crosses the end of one nearer in.
	const sideEnd = (node: FlowchartNodeLayout, side: Side, other: FlowchartNodeLayout) => {
		const key = `${node.id}:${side}`;
		const count = sideEnds.get(key) ?? 0;
		sideEnds.set(key, count + 1);
		const room = Math.max(0, axes.mainSize(node) / 2 - PORT_INSET);
		const shift = Math.sign(axes.main(node) - axes.main(other)) * count * PORT_GAP;
		return axes.main(node) + Math.max(-room, Math.min(room, shift));
	};

	// Loops without a label of one node with both sides taken nest one inside another in the gap after its rank.
	const loopInGap = (node: FlowchartNodeLayout, loop: number) => {
		const spread = Math.min(LOOP_SPREAD + LOOP_STEP * loop, axes.crossSize(node) / 2 - 2);
		const gap = gapAfter(node) + (spread - LOOP_SPREAD) / 2;
		const cross = axes.cross(node);
		return {
			points: [
				axes.point(mainEdge(node, 1, -spread), cross - spread),
				axes.point(gap, cross - spread),
				axes.point(gap, cross + spread),
				axes.point(mainEdge(node, 1, spread), cross + spread),
			],
			labelAt: undefined,
		};
	};

	// A labelled loop with both sides taken goes to the room dagre keeps for its label next to the node, across the
	// flow on the side after it; in LR a label in the gap would reach over the next rank.
	const loopToRoom = (node: FlowchartNodeLayout, label: Box, room: Point, loop: number) => {
		const lane = axes.cross({ x: room[0], y: room[1] });
		const main = axes.main(node);
		const spread = Math.min(axes.mainSize(node) / 2 - 4, axes.mainOf(label) / 2 + 4 + (LOOP_STEP / 2) * loop);
		return {
			points: [
				axes.point(main + spread, crossEdge(node, 1, spread)),
				axes.point(main + spread, lane),
				axes.point(main - spread, lane),
				axes.point(main - spread, crossEdge(node, 1, -spread)),
			],
			labelAt: room,
		};
	};

	// Where a line back leaves or enters a node through a gap: off the middle, so it does not run along a line ahead.
	const offMiddle = (node: FlowchartNodeLayout, side: Side) => axes.cross(node) + (side * axes.crossSize(node)) / 4;

	// Where a line back goes round, and whether it leaves its start and reaches its end through the gaps beside them.
	const backWay = (source: FlowchartNodeLayout, target: FlowchartNodeLayout, key: string) => {
		const side = sideOf(source, target, key);
		return { side, leaves: !isSideFree(source, side), reaches: !isSideFree(target, side) };
	};

	// The track a line back runs on across the gap next to a node, on the side `along` the flow.
	const gapTrack = (node: FlowchartNodeLayout, along: Side, key: string, fromCross: number, toCross: number) => {
		const index = bands.indexOf(bandOf.get(node));
		const next = bands[index + along];
		if (!next) return along < 0 ? gapBefore(node) : gapAfter(node);
		const edge = mainEdge(node, along);
		return turnAt(edge, along < 0 ? next.hi : next.lo, key, fromCross, toCross, {});
	};

	// The loops of a node, narrowest first, take its free sides in turn and nest outwards on each: a wider loop and
	// its label stand outside a narrower one, so no loop runs through another's label.
	const loop = (node: FlowchartNodeLayout, label: Box | null, room: Point, edgeKey: string) => {
		const order = loops.get(node.id).indexOf(edgeKey);
		const picked = pickSide(node, node);
		const free = [picked, -picked as Side].filter((side) => isSideFree(node, side));
		if (!free.length) return label ? loopToRoom(node, label, room, order) : loopInGap(node, order);
		const side = free[order % free.length];
		const nested = Math.floor(order / free.length);
		const labelCross = label ? axes.crossOf(label) : 0;
		const lane =
			crossEdge(node, side) +
			side * (Math.max(LANE_OUTSET, labelCross / 2 + 8) + nested * (LANE_STEP + labelCross));
		const main = axes.main(node);
		// Wide enough to show round its label, never past its own node.
		const around = label ? axes.mainOf(label) / 2 + 4 : LOOP_SPREAD / 2;
		const spread = Math.min(axes.mainSize(node) / 2 - 4, around + (LOOP_STEP / 2) * nested);
		const points = [
			axes.point(main + spread, crossEdge(node, side, spread)),
			axes.point(main + spread, lane),
			axes.point(main - spread, lane),
			axes.point(main - spread, crossEdge(node, side, -spread)),
		];
		const labelAt: Point = [(points[1][0] + points[2][0]) / 2, (points[1][1] + points[2][1]) / 2];
		return { points, labelAt };
	};

	const back = (
		source: FlowchartNodeLayout,
		target: FlowchartNodeLayout,
		label: Box | null,
		room: Point | undefined,
		edgeKey: string,
		[startShift, endShift]: [number | undefined, number | undefined],
	) => {
		if (source === target) return loop(source, label, room, edgeKey);
		const side = sideOf(source, target, edgeKey);
		const lane = takeLane(side, label, source, target);
		const sourceMain = axes.main(source);
		const targetMain = axes.main(target);
		const points: Point[] = [];
		if (isSideFree(source, side)) {
			const at = sideEnd(source, side, target);
			points.push(axes.point(at, crossEdge(source, side, at - sourceMain)), axes.point(at, lane));
		} else {
			const cross = startShift === undefined ? offMiddle(source, side) : axes.cross(source) + startShift;
			const gap = gapTrack(source, -1, `${edgeKey}:leave`, cross, lane);
			points.push(
				axes.point(mainEdge(source, -1, cross - axes.cross(source)), cross),
				axes.point(gap, cross),
				axes.point(gap, lane),
			);
		}
		if (isSideFree(target, side)) {
			const at = sideEnd(target, side, source);
			points.push(axes.point(at, lane), axes.point(at, crossEdge(target, side, at - targetMain)));
		} else {
			const cross = endShift === undefined ? offMiddle(target, side) : axes.cross(target) + endShift;
			const gap = gapTrack(target, 1, `${edgeKey}:reach`, lane, cross);
			points.push(
				axes.point(gap, lane),
				axes.point(gap, cross),
				axes.point(mainEdge(target, 1, cross - axes.cross(target)), cross),
			);
		}
		const onLane = points.filter((point) => Math.abs(axes.cross({ x: point[0], y: point[1] }) - lane) < 0.5);
		const labelAt: Point = [(onLane[0][0] + onLane[1][0]) / 2, (onLane[0][1] + onLane[1][1]) / 2];
		return { points, labelAt };
	};

	// The zones a line forward from `source` to `target` may turn in, nearest the target first.
	const zonesBetween = (source: FlowchartNodeLayout, target: FlowchartNodeLayout) =>
		gaps
			.map((gap, index) => ({ ...gap, index }))
			.filter((gap) => gap.lo >= mainEdge(source, 1) - 0.5 && gap.hi <= mainEdge(target, -1) + 0.5)
			.map((gap) => gap.index)
			.reverse();

	return { forward, back, backWay, planSide, areAdjacent, gaps, zonesBetween };
};

// The lines that close a cycle, found as dagre finds them: depth first, in the order of the code. dagre would turn
// each one round and keep a column of room for it, pushing the chain it spans aside; it is drawn round the chart
// instead, so dagre never sees it. Loops and invisible links stay dagre's.
const linesClosingCycles = (model: FlowchartModel) => {
	const out = new Map<string, number[]>();
	model.edges.forEach((edge, index) => out.set(edge.from, [...(out.get(edge.from) ?? []), index]));
	const open = new Set<string>();
	const seen = new Set<string>();
	const closing = new Set<number>();
	const visit = (id: string) => {
		open.add(id);
		seen.add(id);
		for (const index of out.get(id) ?? []) {
			const edge = model.edges[index];
			if (open.has(edge.to)) {
				if (edge.to !== id && edge.stroke !== "invisible") closing.add(index);
			} else if (!seen.has(edge.to)) visit(edge.to);
		}
		open.delete(id);
	};
	for (const node of model.nodes) if (!seen.has(node.id)) visit(node.id);
	return closing;
};

const layoutGraph = (
	model: FlowchartModel,
	measure: MeasureText,
	dagre: Dagre,
	fixed: Map<string, { width: number; height: number }>,
	titles: Map<string, number> = new Map(),
	rankGap = RANK_GAP,
) => {
	const horizontal = model.direction === "LR" || model.direction === "RL";
	const graph = new dagre.graphlib.Graph({ multigraph: true, compound: true });
	// The band of a subgraph's title is not dagre's to know: the gaps of a chart with subgraphs keep room for it.
	const band = model.clusters.length ? CLUSTER_TITLE_ROOM - CLUSTER_PADDING : 0;
	graph.setGraph({
		rankdir: horizontal ? "LR" : "TB",
		nodesep: NODE_GAP + band,
		ranksep: rankGap + band,
		edgesep: EDGE_GAP,
	});
	graph.setDefaultEdgeLabel(() => ({}));
	// dagre keeps nodes in plain objects: an id such as `constructor` would hit their prototype.
	const keyOf = new Map(model.nodes.map((node, index) => [node.id, `n${index}`]));
	model.clusters.forEach((cluster, index) => keyOf.set(cluster.id, `c${index}`));
	for (const cluster of model.clusters) graph.setNode(keyOf.get(cluster.id), {});

	const nodes = model.nodes.map((node): FlowchartNodeLayout => {
		const kind = node.shape === "diamond" ? "question" : "node";
		const { text, width, height } = layoutText(node.label, kind, measure);
		const size = fixed.get(node.id) ?? nodeSize(node.shape, width, height);
		graph.setNode(keyOf.get(node.id), size);
		return { id: node.id, shape: node.shape, x: 0, y: 0, ...size, text, ...(node.paint && { paint: node.paint }) };
	});
	// A frame dagre made narrower than its title holds a flat node of the title's width, so dagre keeps room for it.
	[...titles].forEach(([id, width], index) => {
		graph.setNode(`t${index}`, { width, height: 0 });
		graph.setParent(`t${index}`, keyOf.get(id));
	});
	for (const item of [...model.nodes, ...model.clusters])
		if (item.parent) graph.setParent(keyOf.get(item.id), keyOf.get(item.parent));

	const closing = linesClosingCycles(model);
	const labels = model.edges.map((edge, index) => {
		// The label is wrapped here and sized as the kit sizes every pill: its lines plus the padding.
		const label = edge.label.length ? layoutText(edge.label, "label", measure) : null;
		const box = label && labelSize(label.text.lines, measure, FONTS.label, LINE_HEIGHT.label);
		if (!closing.has(index))
			graph.setEdge(
				keyOf.get(edge.from),
				keyOf.get(edge.to),
				{
					minlen: edge.minlen,
					labelpos: "c",
					width: box ? box.width + (horizontal ? LABEL_ROOM : 0) : 0,
					height: box ? box.height + (horizontal ? 0 : LABEL_ROOM) : 0,
				},
				`e${index}`,
			);
		return label && { ...box, text: label.text };
	});

	dagre.layout(graph);
	for (const node of nodes) {
		const placed = graph.node(keyOf.get(node.id));
		Object.assign(node, { x: placed.x, y: placed.y });
	}
	// Where dagre put a line: its points, and the middle of its label. A line closing a cycle has no place there.
	const placedOf = (index: number): GraphEdge | undefined => {
		const edge = model.edges[index];
		return graph.edge({ v: keyOf.get(edge.from), w: keyOf.get(edge.to), name: `e${index}` });
	};
	const isWithin = (nodeId: string, clusterId: string) => {
		let parent = model.nodes.find((node) => node.id === nodeId)?.parent;
		while (parent && parent !== clusterId) parent = model.clusters.find((cluster) => cluster.id === parent)?.parent;
		return parent === clusterId;
	};
	// dagre lays the label of a line leaving a subgraph inside its own frame, so the frame drawn round the nodes holds
	// it too: else the label would lie on the border.
	const labelsWithin = (id: string) => {
		const own = graph.node(keyOf.get(id));
		return labels.flatMap((label, index) => {
			const edge = model.edges[index];
			const placed = placedOf(index);
			if (!placed) return [];
			const { x, y } = placed;
			const inOwn = Math.abs(x - own.x) < own.width / 2 && Math.abs(y - own.y) < own.height / 2;
			return label && inOwn && (isWithin(edge.from, id) || isWithin(edge.to, id))
				? [{ x, y, width: label.width, height: label.height }]
				: [];
		});
	};
	// dagre keeps 20 px round a subgraph's nodes, its title left out and the nodes now and then off centre: the frame
	// is drawn round what it holds instead, with the title's band above. A flat title node counts by its width only.
	const frames = new Map<string, { x: number; y: number; width: number; height: number }>();
	const fitFrame = (id: string): { x: number; y: number; width: number; height: number } => {
		if (frames.has(id)) return frames.get(id);
		const held = [
			...nodes.filter((node) => model.nodes.find((item) => item.id === node.id)?.parent === id),
			...model.clusters.filter((cluster) => cluster.parent === id).map((cluster) => fitFrame(cluster.id)),
			...labelsWithin(id),
		];
		const flat = [...titles.keys()]
			.map((titled, index) => (titled === id ? graph.node(`t${index}`) : null))
			.filter(Boolean);
		if (!held.length) return graph.node(keyOf.get(id));
		const left = Math.min(...[...held, ...flat].map((box) => box.x - box.width / 2)) - CLUSTER_PADDING;
		const right = Math.max(...[...held, ...flat].map((box) => box.x + box.width / 2)) + CLUSTER_PADDING;
		const top = Math.min(...held.map((box) => box.y - box.height / 2)) - CLUSTER_TITLE_ROOM;
		const bottom = Math.max(...held.map((box) => box.y + box.height / 2)) + CLUSTER_PADDING;
		const frame = { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top };
		frames.set(id, frame);
		return frame;
	};
	const clusters = model.clusters.map(
		(cluster): FlowchartClusterLayout => ({
			id: cluster.id,
			...fitFrame(cluster.id),
			text: clusterTitle(cluster.label, measure).text,
			...(cluster.paint && { paint: cluster.paint }),
		}),
	);
	return { horizontal, nodes, clusters, labels, placedOf };
};

const routeEdges = (model: FlowchartModel, layout: ReturnType<typeof layoutGraph>) => {
	const { horizontal, nodes, clusters, labels, placedOf } = layout;
	const axes = createAxes(horizontal);
	const byId = new Map(nodes.map((node) => [node.id, node]));
	const flipped = model.direction === "BT" || model.direction === "RL";
	// Labels of lines forward, along the flow, at the points dagre keeps for them.
	const labelBoxes = model.edges.flatMap((edge, index) => {
		const label = labels[index];
		if (!label || axes.main(byId.get(edge.to)) <= axes.main(byId.get(edge.from)) + 0.5) return [];
		const { x, y } = placedOf(index);
		return [{ x, y, width: label.width, height: label.height }];
	});
	const loops = new Map<string, string[]>();
	model.edges
		.map((edge, index) => ({ edge, key: `e${index}`, size: labels[index] ? axes.mainOf(labels[index]) : 0 }))
		.filter(({ edge }) => edge.from === edge.to && edge.stroke !== "invisible")
		.sort((a, b) => a.size - b.size)
		.forEach(({ edge, key }) => loops.set(edge.from, [...(loops.get(edge.from) ?? []), key]));
	const nets = new Map<string, Net>();
	const recorder = createRouter(nodes, clusters, axes, flipped, { mode: "record", nets }, labelBoxes, loops);
	routeWith(model, layout, recorder);
	const { tracks, need } = placeTracks(nets, recorder.gaps);
	const router = createRouter(nodes, clusters, axes, flipped, { mode: "place", tracks }, labelBoxes, loops);
	return { edges: routeWith(model, layout, router), need };
};

const crossesBox = ([a, b]: [Point, Point], box: Box & { x: number; y: number }) =>
	Math.max(a[0], b[0]) > box.x - box.width / 2 + 0.5 &&
	Math.min(a[0], b[0]) < box.x + box.width / 2 - 0.5 &&
	Math.max(a[1], b[1]) > box.y - box.height / 2 + 0.5 &&
	Math.min(a[1], b[1]) < box.y + box.height / 2 - 0.5;

const runsOf = (points: Point[]) => points.slice(1).map((point, index): [Point, Point] => [points[index], point]);

const runLength = ([a, b]: [Point, Point]) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// Another line crossing the label of a line back hides it: the label slides along its run, 4 px a step, to the
// nearest place no other line crosses.
const clearOfLines = (edge: FlowchartEdgeLayout, edges: FlowchartEdgeLayout[]) => {
	const label = edge.label;
	const others = edges.filter((other) => other !== edge).flatMap((other) => runsOf(other.points));
	const isClear = (x: number, y: number) => !others.some((run) => crossesBox(run, { ...label, x, y }));
	if (isClear(label.x, label.y)) return;
	const run = runsOf(edge.points).find(([a, b]) => crossesBox([a, b], { ...label, width: 3, height: 3 }));
	if (!run) return;
	const along = Math.abs(run[0][0] - run[1][0]) > 0.5 ? 0 : 1;
	const half = (along ? label.height : label.width) / 2 + 4;
	const [lo, hi] = [Math.min(run[0][along], run[1][along]) + half, Math.max(run[0][along], run[1][along]) - half];
	const middle = along ? label.y : label.x;
	for (let step = 4; step <= hi - lo; step += 4)
		for (const at of [middle - step, middle + step]) {
			if (at < lo || at > hi) continue;
			const [x, y] = along ? [label.x, at] : [at, label.y];
			if (!isClear(x, y)) continue;
			[label.x, label.y] = [x, y];
			return;
		}
};

const overlapsBox = (a: Box & { x: number; y: number }, b: Box & { x: number; y: number }) =>
	Math.abs(a.x - b.x) < (a.width + b.width) / 2 && Math.abs(a.y - b.y) < (a.height + b.height) / 2;

// A label of a line forward stands in the middle of the line's longest run along the flow, off its rounded corners
// and its arrowhead. Where another line, label or node is in the way, it takes the nearest free place on that run;
// with none, it stays at dagre's point.
const centreLabel = (
	edge: FlowchartEdgeLayout,
	edges: FlowchartEdgeLayout[],
	nodes: FlowchartNodeLayout[],
	axes: Axes,
) => {
	const label = edge.label;
	const at = ([x, y]: Point) => ({ x, y });
	const runs = runsOf(edge.points)
		.map((run, index, all) => ({ run, first: index === 0, last: index === all.length - 1 }))
		.filter(({ run: [a, b] }) => Math.abs(axes.cross(at(a)) - axes.cross(at(b))) < 0.5);
	if (!runs.length) return;
	const { run, first, last } = runs.reduce((longest, item) =>
		runLength(item.run) > runLength(longest.run) + 0.5 ? item : longest,
	);
	const [from, to] = run.map((point) => axes.main(at(point)));
	const way = Math.sign(to - from);
	const half = axes.mainOf(label) / 2;
	const lo = from + way * ((first ? 0 : EDGE.arc) + 4 + half);
	const hi = to - way * ((last ? HEAD_SIZE.length : EDGE.arc) + 4 + half);
	if ((hi - lo) * way < 0) return;
	const cross = axes.cross(at(run[0]));
	const others = edges.filter((other) => other !== edge);
	const isClear = (main: number) => {
		const box = { ...label, ...at(axes.point(main, cross)) };
		return (
			!others.some((other) => runsOf(other.points).some((line) => crossesBox(line, box))) &&
			!others.some((other) => other.label && overlapsBox(box, other.label)) &&
			!nodes.some((node) => overlapsBox(box, node))
		);
	};
	const middle = (from + to) / 2;
	const reach = Math.abs(hi - lo) / 2;
	for (let step = 0; step <= reach; step += 4)
		for (const main of step ? [middle - step, middle + step] : [middle]) {
			if ((main - lo) * way < -0.5 || (hi - main) * way < -0.5 || !isClear(main)) continue;
			[label.x, label.y] = axes.point(main, cross);
			return;
		}
};

const routeWith = (
	model: FlowchartModel,
	layout: ReturnType<typeof layoutGraph>,
	router: ReturnType<typeof createRouter>,
) => {
	const { horizontal, nodes, labels, placedOf } = layout;
	const axes = createAxes(horizontal);
	const byId = new Map(nodes.map((node) => [node.id, node]));
	const isForward = (edge: FlowchartEdge) => axes.main(byId.get(edge.to)) > axes.main(byId.get(edge.from)) + 0.5;
	// Between neighbouring ranks dagre's inner points only shift the line aside; a label keeps its point.
	const isStraight = (edge: FlowchartEdge, index: number) =>
		edge.stroke !== "invisible" &&
		!labels[index] &&
		isForward(edge) &&
		router.areAdjacent(byId.get(edge.from), byId.get(edge.to));
	// A line back between two nodes has no place in dagre's layout: its label goes on its lane round the chart.
	const keepsDagreLabelPoint = (edge: FlowchartEdge) =>
		isForward(edge) || edge.from === edge.to || edge.stroke === "invisible";
	// A long line turns once where nothing stands in its way, instead of stepping round dagre's points.
	const obstacles = [
		...nodes,
		...labels.flatMap((label, index) => {
			if (!label || !keepsDagreLabelPoint(model.edges[index])) return [];
			const { x, y } = placedOf(index);
			return [{ id: `label:${index}`, x, y, width: label.width, height: label.height }];
		}),
	];
	const isFree = (points: Point[], ends: string[]) =>
		points.slice(1).every((point, at) => {
			const [a, b] = [points[at], point];
			return obstacles.every((box) => {
				if (ends.includes(box.id)) return true;
				const [left, right] = [box.x - box.width / 2 - 4, box.x + box.width / 2 + 4];
				const [top, bottom] = [box.y - box.height / 2 - 4, box.y + box.height / 2 + 4];
				return (
					Math.max(a[0], b[0]) <= left ||
					Math.min(a[0], b[0]) >= right ||
					Math.max(a[1], b[1]) <= top ||
					Math.min(a[1], b[1]) >= bottom
				);
			});
		});
	// As in Pele: the ends on one side of a node have places of their own, 10 px apart round the middle, in the order
	// of where their lines lead.
	const spreadEnds = () => {
		const ports = new Map<number, [number | undefined, number | undefined]>();
		const trunks = new Set<string>();
		const sides = new Map<string, { index: number; toward: number; end: 0 | 1 }[]>();
		const addEnd = (key: string, index: number, toward: number, end: 0 | 1) =>
			sides.set(key, [...(sides.get(key) ?? []), { index, toward, end }]);
		const toward = (edge: FlowchartEdge, index: number, end: "from" | "to") => {
			if (labels[index]) {
				const { x, y } = placedOf(index);
				return axes.cross({ x, y });
			}
			return axes.cross(byId.get(end === "from" ? edge.to : edge.from));
		};
		model.edges.forEach((edge, index) => {
			if (edge.stroke === "invisible" || edge.from === edge.to) return;
			if (isForward(edge)) {
				addEnd(`from:${edge.from}`, index, toward(edge, index, "from"), 0);
				addEnd(`to:${edge.to}`, index, toward(edge, index, "to"), 1);
				return;
			}
			// A line back that goes through the gap beside a node takes a place on that side too, the one towards
			// its lane: it leaves through the side lines forward come in by, and reaches the side they leave by.
			const way = router.backWay(byId.get(edge.from), byId.get(edge.to), `e${index}`);
			if (way.leaves) addEnd(`to:${edge.from}`, index, way.side * Number.MAX_VALUE, 0);
			if (way.reaches) addEnd(`from:${edge.to}`, index, way.side * Number.MAX_VALUE, 1);
		});
		const roomOf = (key: string) =>
			Math.max(0, axes.crossSize(byId.get(key.slice(key.indexOf(":") + 1))) / 2 - PORT_INSET);
		for (const [key, ends] of sides) {
			const room = roomOf(key);
			// Ends closer than 10 px read as one: on a side too short for them the lines meet in the middle.
			if ((ends.length - 1) * PORT_GAP > 2 * room) {
				trunks.add(key);
				continue;
			}
			const step = ends.length > 1 ? PORT_GAP : 0;
			ends.sort((a, b) => a.toward - b.toward || a.index - b.index);
			ends.forEach(({ index, end }, at) => {
				const port = ports.get(index) ?? [undefined, undefined];
				port[end] = (at - (ends.length - 1) / 2) * step;
				ports.set(index, port);
			});
		}
		// An end alone on its side slides along it to make its line straight, where the side is long enough. A line
		// with a label runs through it, so its ends slide to the label's level.
		const slide = (key: string, port: [number | undefined, number | undefined], end: 0 | 1, to: number) => {
			const node = byId.get(key.slice(key.indexOf(":") + 1));
			const shift = to - axes.cross(node);
			if (sides.get(key).length === 1 && Math.abs(shift) <= roomOf(key)) port[end] = shift;
		};
		for (const [index, port] of ports) {
			const edge = model.edges[index];
			if (!isForward(edge)) continue;
			const [from, to] = [`from:${edge.from}`, `to:${edge.to}`];
			if (labels[index]) {
				const { x, y } = placedOf(index);
				slide(from, port, 0, axes.cross({ x, y }));
				slide(to, port, 1, axes.cross({ x, y }));
				continue;
			}
			const [start = 0, end = 0] = port;
			const [source, target] = [axes.cross(byId.get(edge.from)) + start, axes.cross(byId.get(edge.to)) + end];
			if (Math.abs(target - source) < 0.5) continue;
			const before = port[0];
			slide(from, port, 0, target);
			if (port[0] === before) slide(to, port, 1, source);
		}
		return { ports, trunks };
	};
	// Lines back take their sides and lanes shortest first: a longer one then runs outside the shorter ones and crosses
	// none of them.
	const lineBackSpan = (edge: FlowchartEdge) =>
		isForward(edge) || edge.from === edge.to || edge.stroke === "invisible"
			? -1
			: Math.abs(axes.main(byId.get(edge.to)) - axes.main(byId.get(edge.from)));
	const routeOrder = model.edges
		.map((edge, index) => ({ edge, index }))
		.sort((a, b) => lineBackSpan(a.edge) - lineBackSpan(b.edge));
	for (const { edge, index } of routeOrder)
		if (lineBackSpan(edge) >= 0)
			router.planSide(byId.get(edge.from), byId.get(edge.to), labels[index], `e${index}`);
	const { ports, trunks } = spreadEnds();
	const shiftFor = (index: number): [number, number] => {
		const [start, end] = ports.get(index) ?? [];
		return [start ?? 0, end ?? 0];
	};
	const trunksOf = (edge: FlowchartEdge) => ({
		trunkFrom: trunks.has(`from:${edge.from}`),
		trunkTo: trunks.has(`to:${edge.to}`),
	});

	// A line between neighbouring ranks turns nearest the middle of the gap where it can, a longer one nearest its end.
	const oneTurn = (edge: FlowchartEdge, index: number) => {
		if (labels[index] || !isForward(edge)) return null;
		const [source, target] = [byId.get(edge.from), byId.get(edge.to)];
		const zones = router.zonesBetween(source, target);
		const middle =
			(axes.main(source) + axes.mainSize(source) / 2 + axes.main(target) - axes.mainSize(target) / 2) / 2;
		const offMiddle = (zone: number) =>
			Math.abs((router.gaps[zone].lo + router.gaps[zone].hi) / 2 - middle) +
			(zone - zones[zones.length - 1]) * 1e-6;
		const order = isStraight(edge, index) ? [...zones].sort((a, b) => offMiddle(a) - offMiddle(b)) : zones;
		const zone = order.find((zone) =>
			isFree(
				router.forward(source, target, [], `e${index}`, shiftFor(index), {
					zone,
					trial: true,
					...trunksOf(edge),
				}),
				[edge.from, edge.to],
			),
		);
		return zone === undefined
			? null
			: router.forward(source, target, [], `e${index}`, shiftFor(index), { zone, ...trunksOf(edge) });
	};

	const route = (edge: FlowchartEdge, index: number): FlowchartEdgeLayout => {
		const source = byId.get(edge.from);
		const target = byId.get(edge.to);
		const routed = {
			id: `e${index}`,
			from: edge.from,
			to: edge.to,
			start: edge.start,
			end: edge.end,
			stroke: edge.stroke,
			...(edge.thick && { thick: true }),
			...(edge.tone && { tone: edge.tone }),
		};
		const label = labels[index];
		const placed = placedOf(index);
		// Mermaid hides the line of an invisible link, not its label.
		if (edge.stroke === "invisible")
			return { ...routed, points: [], ...(label && { label: { ...label, x: placed.x, y: placed.y } }) };

		// A line that finds no way free of nodes and labels with one turn follows dagre's points, which keep clear of them.
		const { points, labelAt } = isForward(edge)
			? {
					points:
						oneTurn(edge, index) ??
						router.forward(
							source,
							target,
							placed.points.slice(1, -1),
							`e${index}`,
							shiftFor(index),
							trunksOf(edge),
						),
					labelAt: undefined,
				}
			: router.back(
					source,
					target,
					label,
					placed && [placed.x, placed.y],
					`e${index}`,
					ports.get(index) ?? [undefined, undefined],
				);
		const at: Point = labelAt ?? [placed.x, placed.y];
		return { ...routed, points, ...(label && { label: { ...label, x: at[0], y: at[1] } }) };
	};
	const edges: FlowchartEdgeLayout[] = [];
	for (const { edge, index } of routeOrder) edges[index] = route(edge, index);
	edges.forEach((edge, index) => {
		const own = model.edges[index];
		if (edge.label && own.stroke !== "invisible" && isForward(own)) centreLabel(edge, edges, nodes, axes);
	});
	for (const edge of edges)
		if (edge.label && !isForward(model.edges[Number(edge.id.slice(1))])) clearOfLines(edge, edges);
	return edges;
};

// BT turns a frame over with the flow, its title's band to the bottom: each frame, innermost first, gets it back above.
const raiseTitleBands = (model: FlowchartModel, part: Part) => {
	const depth = (id: string): number => {
		const parent = model.clusters.find((cluster) => cluster.id === id)?.parent;
		return parent ? 1 + depth(parent) : 0;
	};
	for (const frame of [...part.clusters].sort((a, b) => depth(b.id) - depth(a.id))) {
		const held = [
			...part.nodes.filter((node) => model.nodes.find((item) => item.id === node.id)?.parent === frame.id),
			...part.clusters.filter(
				(other) => model.clusters.find((item) => item.id === other.id)?.parent === frame.id,
			),
		];
		if (!held.length) continue;
		const top = Math.min(...held.map((box) => box.y - box.height / 2)) - CLUSTER_TITLE_ROOM;
		const bottom = Math.max(...held.map((box) => box.y + box.height / 2)) + CLUSTER_PADDING;
		Object.assign(frame, { y: (top + bottom) / 2, height: bottom - top });
	}
};

interface Part {
	nodes: FlowchartNodeLayout[];
	clusters: FlowchartClusterLayout[];
	edges: FlowchartEdgeLayout[];
}

const movePart = (part: Part, move: (point: Point) => Point) => {
	for (const item of [...part.nodes, ...part.clusters]) [item.x, item.y] = move([item.x, item.y]);
	for (const edge of part.edges) {
		edge.points = edge.points.map(move);
		if (edge.label) [edge.label.x, edge.label.y] = move([edge.label.x, edge.label.y]);
	}
};

const bounds = (part: Part) => {
	const boxes = [
		...part.nodes,
		...part.clusters,
		...part.edges.flatMap((edge) => edge.points.map(([x, y]) => ({ x, y, width: 10, height: 10 }))),
		...part.edges.flatMap((edge) => (edge.label ? [edge.label] : [])),
	];
	return {
		left: Math.min(...boxes.map((box) => box.x - box.width / 2)),
		top: Math.min(...boxes.map((box) => box.y - box.height / 2)),
		right: Math.max(...boxes.map((box) => box.x + box.width / 2)),
		bottom: Math.max(...boxes.map((box) => box.y + box.height / 2)),
	};
};

const insideOf = (model: FlowchartModel, clusterId: string) => {
	const clusters = new Set([clusterId]);
	for (let grew = true; grew; ) {
		grew = false;
		for (const cluster of model.clusters)
			if (cluster.parent && clusters.has(cluster.parent) && !clusters.has(cluster.id)) {
				clusters.add(cluster.id);
				grew = true;
			}
	}
	clusters.delete(clusterId);
	const nodes = new Set(
		model.nodes
			.filter((node) => node.parent && (node.parent === clusterId || clusters.has(node.parent)))
			.map((node) => node.id),
	);
	return { nodes, clusters };
};

// Mermaid's rule: a subgraph no line crosses is laid out apart, in its own direction, and without one across the
// direction around it (TB for anything but TB, which gives LR); a subgraph a line crosses takes the chart's.
const ownDirectionClusters = (model: FlowchartModel) => {
	const taken = new Set<string>();
	const picked: FlowchartCluster[] = [];
	const depth = (cluster: FlowchartCluster): number =>
		cluster.parent ? 1 + depth(model.clusters.find((other) => other.id === cluster.parent)) : 0;
	for (const cluster of [...model.clusters].sort((a, b) => depth(a) - depth(b))) {
		if (taken.has(cluster.id)) continue;
		const direction = cluster.direction ?? (model.direction === "TB" ? "LR" : "TB");
		if (direction === model.direction) continue;
		const inside = insideOf(model, cluster.id);
		if (model.edges.some((edge) => inside.nodes.has(edge.from) !== inside.nodes.has(edge.to))) continue;
		picked.push({ ...cluster, direction });
		for (const id of [...inside.nodes, ...inside.clusters]) taken.add(id);
	}
	return { picked, taken };
};

const layoutPart = (model: FlowchartModel, measure: MeasureText, dagre: Dagre): Part => {
	const { picked, taken } = ownDirectionClusters(model);
	const fixed = new Map<string, { width: number; height: number }>();
	const inner = new Map<string, { part: Part; box: ReturnType<typeof bounds> }>();
	for (const cluster of picked) {
		const inside = insideOf(model, cluster.id);
		const free = <Item extends { parent?: string }>(item: Item) =>
			item.parent === cluster.id ? { ...item, parent: undefined } : item;
		const part = layoutPart(
			{
				direction: cluster.direction,
				nodes: model.nodes.filter((node) => inside.nodes.has(node.id)).map(free),
				clusters: model.clusters.filter((other) => inside.clusters.has(other.id)).map(free),
				edges: model.edges.filter((edge) => inside.nodes.has(edge.from)),
			},
			measure,
			dagre,
		);
		const box = bounds(part);
		const titleWidth = clusterTitle(cluster.label, measure).width + 2 * CLUSTER_PADDING;
		inner.set(cluster.id, { part, box });
		fixed.set(cluster.id, {
			width: Math.max(box.right - box.left + 2 * CLUSTER_PADDING, titleWidth),
			height: box.bottom - box.top + CLUSTER_TITLE_ROOM + CLUSTER_PADDING,
		});
	}

	const reduced: FlowchartModel = {
		direction: model.direction,
		nodes: [
			...model.nodes.filter((node) => !taken.has(node.id)),
			...picked.map((cluster) => ({ id: cluster.id, shape: "rect" as const, label: [], parent: cluster.parent })),
		],
		clusters: model.clusters.filter(
			(cluster) => !taken.has(cluster.id) && !picked.some((own) => own.id === cluster.id),
		),
		edges: model.edges.filter((edge) => !taken.has(edge.from)),
	};
	// Frames narrower than their titles widen from the innermost out: an inner frame may widen the one around it.
	const titles = new Map<string, number>();
	let graph = layoutGraph(reduced, measure, dagre, fixed);
	// Each round a short frame's flat node grows, at most two rounds a level; the bound only guards the loop.
	for (let round = 0; round <= 2 * reduced.clusters.length + 1; round++) {
		const short = graph.clusters.flatMap((frame) => {
			const label = reduced.clusters.find((cluster) => cluster.id === frame.id).label;
			const title = clusterTitle(label, measure).width;
			const missing = title + 2 * CLUSTER_PADDING - frame.width;
			return missing > 0.5 ? [{ id: frame.id, missing, title }] : [];
		});
		const isAround = (outer: string, inner: string) =>
			insideOf(reduced, outer).clusters.has(inner) && short.some((frame) => frame.id === inner);
		const innermost = short.filter((frame) => !short.some((other) => isAround(frame.id, other.id)));
		if (!innermost.length) break;
		// The first flat node is as wide as the frame misses, less the node gap it brings. In a row narrower than the
		// widest (in LR, a rank) it widens nothing, so the next round it takes the title's whole width, then grows on.
		for (const { id, missing, title } of innermost)
			titles.set(
				id,
				titles.has(id) ? Math.max(title, titles.get(id) + missing) : Math.max(1, missing - NODE_GAP),
			);
		graph = layoutGraph(reduced, measure, dagre, fixed, titles);
	}
	let routed = routeEdges(reduced, graph);
	// A gap too narrow for its tracks, 12 px apart, widens the gaps once.
	if (routed.need > 0.5) {
		graph = layoutGraph(reduced, measure, dagre, fixed, titles, RANK_GAP + Math.min(routed.need, 2 * RANK_GAP));
		routed = routeEdges(reduced, graph);
	}
	const part: Part = { nodes: graph.nodes, clusters: graph.clusters, edges: routed.edges };
	// BT and RL are laid out as TB and LR and turned over along the flow.
	if (model.direction === "BT" || model.direction === "RL")
		movePart(part, ([x, y]) => (graph.horizontal ? [-x, y] : [x, -y]));
	if (model.direction === "BT") raiseTitleBands(reduced, part);

	for (const cluster of picked) {
		const holder = part.nodes.find((node) => node.id === cluster.id);
		const { part: own, box } = inner.get(cluster.id);
		const left = holder.x - holder.width / 2 + (holder.width - (box.right - box.left)) / 2;
		const top = holder.y - holder.height / 2 + CLUSTER_TITLE_ROOM;
		movePart(own, ([x, y]) => [x + left - box.left, y + top - box.top]);
		part.nodes = [...part.nodes.filter((node) => node !== holder), ...own.nodes];
		part.clusters.push(
			{
				...holder,
				text: clusterTitle(cluster.label, measure).text,
				...(cluster.paint && { paint: cluster.paint }),
			},
			...own.clusters,
		);
		part.edges.push(...own.edges);
	}
	return part;
};

const layoutFlowchart = (model: FlowchartModel, measure: MeasureText, dagre: Dagre): FlowchartLayout => {
	const part = layoutPart(model, measure, dagre);
	const box = bounds(part);
	const titleHeight = model.title ? TITLE_BAND.diagram : 0;
	const dx = MARGIN - box.left;
	const dy = MARGIN + titleHeight - box.top;
	movePart(part, ([x, y]) => [x + dx, y + dy]);
	const titleWidth = model.title ? measure(model.title, FONTS.title) : 0;
	return {
		width: Math.ceil(Math.max(box.right - box.left, titleWidth) + 2 * MARGIN),
		height: Math.ceil(box.bottom - box.top + titleHeight + 2 * MARGIN),
		...(model.title && { title: { text: model.title, y: MARGIN + TITLE_BAND.diagram / 2 } }),
		nodes: part.nodes,
		// Outer frames first: a frame is drawn over the one it sits in.
		clusters: [...part.clusters].sort((a, b) => b.width * b.height - a.width * a.height),
		// A subgraph laid out apart numbers its lines from its own start: the ids are given again, chart-wide.
		edges: part.edges.map((edge, index) => ({ ...edge, id: `e${index}` })),
	};
};

export default layoutFlowchart;
