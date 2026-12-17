import type { FlowchartLayout, Point } from "../layoutFlowchart";

// One length for every stretch of a line: up to a label, past it, up to an arrowhead, up to a turn. An arc of 12 px
// reads as half line, so a stretch that ends in a turn takes 6 px more.
const RUN = 20;
const ARC = 6;
const ROUNDING = 0.5;

type Edge = FlowchartLayout["edges"][number];

const lengthOf = ([from, to]: [Point, Point]) => Math.hypot(to[0] - from[0], to[1] - from[1]);

const isBetween = (value: number, a: number, b: number) =>
	value >= Math.min(a, b) - ROUNDING && value <= Math.max(a, b) + ROUNDING;

const runsOf = (edge: Edge) => edge.points.slice(1).map((point, index): [Point, Point] => [edge.points[index], point]);

const missingAtEnds = (runs: [Point, Point][]) =>
	runs.length > 1
		? [
				{ place: "first run", left: lengthOf(runs[0]) - ARC - RUN },
				{ place: "last run", left: lengthOf(runs[runs.length - 1]) - ARC - RUN },
			]
		: [];

// What a line shows before and after its label, on the run the label stands on.
export const labelStretches = (edge: Edge) => {
	const { label } = edge;
	if (!label) return [];
	const runs = runsOf(edge);
	const at = runs.findIndex(([a, b]) => isBetween(label.x, a[0], b[0]) && isBetween(label.y, a[1], b[1]));
	if (at < 0) return [];
	const [a, b] = runs[at];
	const axis = Math.abs(a[0] - b[0]) > ROUNDING ? 0 : 1;
	const [middle, half] = axis ? [label.y, label.height / 2] : [label.x, label.width / 2];
	return [
		Math.abs(a[axis] - middle) - half - (at > 0 ? ARC : 0),
		Math.abs(b[axis] - middle) - half - (at < runs.length - 1 ? ARC : 0),
	];
};

const shortStretches = (layout: FlowchartLayout) =>
	layout.edges
		.filter((edge) => edge.from !== edge.to)
		.flatMap((edge) => {
			const runs = runsOf(edge);
			const atLabel = labelStretches(edge).map((stretch) => ({ place: "at the label", left: stretch - RUN }));
			return [...missingAtEnds(runs), ...atLabel]
				.filter(({ left }) => left < -1)
				.map(({ place, left }) => `${edge.from}>${edge.to}, ${place}: ${Math.round(left)}`);
		});

export default shortStretches;
