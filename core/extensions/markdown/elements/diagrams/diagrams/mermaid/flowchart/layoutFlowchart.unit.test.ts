import dagre from "dagre";
import withMermaid from "../withMermaid";

// app/test/__mocks__/mermaid.js stands in for mermaid everywhere else; the layout is checked on real models.
jest.unmock("mermaid");

import type { MeasureText } from "../../kit/measureText";
import { LANE_OUTSET } from "../../kit/routing";
import { FONTS, QUESTION } from "../../kit/tokens";
import BOARD_CHARTS from "./fixtures/boardCharts";
import BOARD_STYLED_CHARTS from "./fixtures/boardStyledCharts";
import BOARD_SUBGRAPH_CHARTS from "./fixtures/boardSubgraphCharts";
import COPY_ATTACHMENTS from "./fixtures/copyAttachments";
import shortStretches, { labelStretches } from "./fixtures/shortStretches";
import getFlowchartModel from "./getFlowchartModel";
import layoutFlowchart, { type FlowchartLayout, type Point, QUADS } from "./layoutFlowchart";

const measure: MeasureText = (text, { size }) => text.length * size * 0.6;

const layoutOf = async (text: string) => {
	const model = await withMermaid((mermaid) => getFlowchartModel(mermaid, text));
	if (!model) throw new Error(`mermaid draws it: ${text}`);
	return layoutFlowchart(model, measure, dagre);
};

interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

const boxOf = ({ x, y, width, height }: { x: number; y: number; width: number; height: number }): Box => ({
	left: x - width / 2,
	top: y - height / 2,
	right: x + width / 2,
	bottom: y + height / 2,
});

const isInside = ([x, y]: Point, box: Box) =>
	x > box.left + 0.5 && x < box.right - 0.5 && y > box.top + 0.5 && y < box.bottom - 0.5;

const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

// One sample a pixel: a long run must not step over a small node.
const samples = (from: Point, to: Point) => {
	const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1])));
	return Array.from(
		{ length: steps + 1 },
		(_, step): Point => [
			from[0] + ((to[0] - from[0]) * step) / steps,
			from[1] + ((to[1] - from[1]) * step) / steps,
		],
	);
};

const segments = (points: Point[]) => points.slice(1).map((point, index) => [points[index], point] as const);

const linesThroughNodes = (layout: FlowchartLayout) =>
	layout.edges.flatMap((edge) =>
		layout.nodes
			.filter((node) => node.id !== edge.from && node.id !== edge.to)
			.filter((node) =>
				segments(edge.points).some(([from, to]) =>
					samples(from, to).some((point) => isInside(point, boxOf(node))),
				),
			)
			.map((node) => `${edge.from}>${edge.to} through ${node.id}`),
	);

const labelsOnNodes = (layout: FlowchartLayout) => {
	const labels = layout.edges.filter((edge) => edge.label);
	return [
		...labels.flatMap((edge) =>
			layout.nodes
				.filter((node) => overlap(boxOf(edge.label), boxOf(node)))
				.map((node) => `label ${edge.from}>${edge.to} on ${node.id}`),
		),
		...labels.flatMap((edge, index) =>
			labels
				.slice(index + 1)
				.filter((other) => overlap(boxOf(edge.label), boxOf(other.label)))
				.map((other) => `labels ${edge.from}>${edge.to} and ${other.from}>${other.to}`),
		),
	];
};

const isStraight = ([from, to]: readonly [Point, Point]) => from[0] === to[0] || from[1] === to[1];

// Two lines back with no end in common, drawn along one straight line, read as one.
const sharedLanes = (layout: FlowchartLayout, isBack: (edge: FlowchartLayout["edges"][number]) => boolean) => {
	const backs = layout.edges.filter(isBack);
	const runs = backs.flatMap((edge) =>
		segments(edge.points)
			.filter(isStraight)
			.map((run) => ({ edge, run })),
	);
	return runs.flatMap(({ edge, run }, index) =>
		runs.slice(index + 1).filter(({ edge: other, run: otherRun }) => {
			if (other === edge || [other.from, other.to].some((id) => id === edge.from || id === edge.to)) return false;
			const vertical =
				run[0][0] === run[1][0] && otherRun[0][0] === otherRun[1][0] && run[0][0] === otherRun[0][0];
			const horizontal =
				run[0][1] === run[1][1] && otherRun[0][1] === otherRun[1][1] && run[0][1] === otherRun[0][1];
			const axis = vertical ? 1 : 0;
			if (!vertical && !horizontal) return false;
			const lo = Math.max(Math.min(run[0][axis], run[1][axis]), Math.min(otherRun[0][axis], otherRun[1][axis]));
			const hi = Math.min(Math.max(run[0][axis], run[1][axis]), Math.max(otherRun[0][axis], otherRun[1][axis]));
			return hi - lo > 20;
		}),
	);
};

// A label stands in its line or, for a loop in a gap, right beside it.
const distanceToLine = (points: Point[], box: Box) =>
	Math.min(
		...segments(points).flatMap(([from, to]) =>
			samples(from, to).map(([x, y]) =>
				Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom)),
			),
		),
	);

// A line back runs against the flow of the chart; a loop is not one.
const isBackIn = (layout: FlowchartLayout, text: string) => {
	const across = /^\s*(flowchart|graph)\s+(LR|RL)\b/m.test(text);
	const reversed = /^\s*(flowchart|graph)\s+(BT|RL)\b/m.test(text) ? -1 : 1;
	const main = (id: string) => {
		const node = layout.nodes.find((candidate) => candidate.id === id);
		return (across ? node.x : node.y) * reversed;
	};
	return (edge: FlowchartLayout["edges"][number]) => edge.from !== edge.to && main(edge.to) < main(edge.from);
};

const runLength = ([from, to]: readonly [Point, Point]) => Math.hypot(to[0] - from[0], to[1] - from[1]);

// A run shorter than a corner leaves an arrowhead sitting on a stub.
const shortRuns = (layout: FlowchartLayout) =>
	layout.edges
		.filter((edge) => edge.from !== edge.to)
		.filter((edge) => segments(edge.points).some((run) => runLength(run) < 4))
		.map((edge) => `${edge.from}>${edge.to}`);

// Two lines at one node running over each other in opposite directions read as one line.
const counterRuns = (layout: FlowchartLayout) => {
	const runs = layout.edges.flatMap((edge) => segments(edge.points).map((run) => ({ edge, run })));
	return runs.flatMap(({ edge, run }, index) =>
		runs.slice(index + 1).flatMap(({ edge: other, run: otherRun }) => {
			if (other === edge || !isStraight(run) || !isStraight(otherRun)) return [];
			const vertical =
				run[0][0] === run[1][0] && otherRun[0][0] === otherRun[1][0] && run[0][0] === otherRun[0][0];
			const horizontal =
				run[0][1] === run[1][1] && otherRun[0][1] === otherRun[1][1] && run[0][1] === otherRun[0][1];
			if (!vertical && !horizontal) return [];
			const axis = vertical ? 1 : 0;
			const direction = Math.sign(run[1][axis] - run[0][axis]) * Math.sign(otherRun[1][axis] - otherRun[0][axis]);
			const lo = Math.max(Math.min(run[0][axis], run[1][axis]), Math.min(otherRun[0][axis], otherRun[1][axis]));
			const hi = Math.min(Math.max(run[0][axis], run[1][axis]), Math.max(otherRun[0][axis], otherRun[1][axis]));
			return direction < 0 && hi - lo > 6 ? [`${edge.from}>${edge.to} against ${other.from}>${other.to}`] : [];
		}),
	);
};

const labelsOffLines = (layout: FlowchartLayout) =>
	layout.edges
		.filter((edge) => edge.label && distanceToLine(edge.points, boxOf(edge.label)) > 6)
		.map((edge) => `${edge.from}>${edge.to}`);

const linesThroughLabels = (layout: FlowchartLayout) =>
	layout.edges.flatMap((edge) =>
		layout.edges
			.filter((other) => other !== edge && other.label)
			.filter((other) =>
				segments(edge.points).some(([from, to]) =>
					samples(from, to).some((point) => isInside(point, boxOf(other.label))),
				),
			)
			.map((other) => `${edge.from}>${edge.to} through the label of ${other.from}>${other.to}`),
	);

// Two lines closer than 5 px over more than 12 px read as one; lines of one node may share a trunk exactly.
const linesAlongside = (layout: FlowchartLayout) => {
	const runs = layout.edges.flatMap((edge) =>
		segments(edge.points)
			.filter(isStraight)
			.map((run) => ({ edge, run })),
	);
	return runs.flatMap(({ edge, run }, index) =>
		runs.slice(index + 1).flatMap(({ edge: other, run: otherRun }) => {
			if (other === edge) return [];
			const vertical = run[0][0] === run[1][0];
			if (vertical !== (otherRun[0][0] === otherRun[1][0])) return [];
			const [axis, across] = vertical ? [1, 0] : [0, 1];
			const lo = Math.max(Math.min(run[0][axis], run[1][axis]), Math.min(otherRun[0][axis], otherRun[1][axis]));
			const hi = Math.min(Math.max(run[0][axis], run[1][axis]), Math.max(otherRun[0][axis], otherRun[1][axis]));
			const apart = Math.abs(run[0][across] - otherRun[0][across]);
			const shared = edge.from === other.from || edge.to === other.to;
			return apart < 5 && (apart > 0.5 || !shared) && hi - lo > 12
				? [`${edge.from}>${edge.to} along ${other.from}>${other.to}`]
				: [];
		}),
	);
};

// A line forward that steps back along the flow turns into a knot once its corners are rounded.
const linesForwardStepBack = (layout: FlowchartLayout, text: string) => {
	const isBack = isBackIn(layout, text);
	const across = /^\s*(flowchart|graph)\s+(LR|RL)\b/m.test(text);
	const reversed = /^\s*(flowchart|graph)\s+(BT|RL)\b/m.test(text) ? -1 : 1;
	return layout.edges
		.filter((edge) => edge.from !== edge.to && !isBack(edge))
		.filter((edge) =>
			segments(edge.points).some(([from, to]) => (across ? to[0] - from[0] : to[1] - from[1]) * reversed < -0.5),
		)
		.map((edge) => `${edge.from}>${edge.to}`);
};

// Where a line back of a top-down chart runs round it: the x of its longest upright run.
const laneOf = (edge: FlowchartLayout["edges"][number]) =>
	segments(edge.points)
		.filter(([from, to]) => from[0] === to[0])
		.reduce((longest, run) => (runLength(run) > runLength(longest) ? run : longest))[0][0];

const nodeOf = (layout: FlowchartLayout, id: string) => layout.nodes.find((node) => node.id === id);
const edgeOf = (layout: FlowchartLayout, from: string, to: string) =>
	layout.edges.find((edge) => edge.from === from && edge.to === to);

const SYNTHETIC = {
	"two lines back into one node": "flowchart TB\n    A --> B --> C --> D\n    C --> A\n    D --> A",
	"a line back past a wide node":
		'flowchart TB\n    A --> B["Очень широкий узел посередине схемы, шире всех остальных"] --> C\n    C --> A',
	"two lines back across": "flowchart LR\n    A --> B --> C --> D\n    C -->|снова| A\n    D -->|опять| B",
	"lines back from one rank": "flowchart TB\n    A --> B & C & D\n    B --> A\n    C --> A\n    D --> A",
	"a loop between neighbours": "flowchart TB\n    A --> B & C & D\n    C -->|еще| C",
	"a line there and back": "flowchart TB\n    A --> B\n    B --> A",
	"lines between two ranks": "flowchart TB\n    A & B --> C & D",
	"a line back out of a rank of three": "flowchart TB\n    S --> X & A & Y\n    A --> C\n    C --> A",
	"a loop between neighbours across": "flowchart LR\n    A --> B & C & D\n    C -->|еще раз| C",
	"a labelled line back past a rank": "flowchart TB\n    A --> X & B & Y\n    B -->|назад| A",
	"a chain crossed by a line back":
		"flowchart TD\n    S[Звонок] --> Q{Что хочет клиент}\n    Q --> C[Карта]\n    Q --> P[Поддержка]\n    C --> I[Заинтересованность]\n    I --> W[Возражения]\n    W -->|Подобрать другую карту| C",
	"a line back below a wide node":
		'flowchart TB\n    A[Старт] --> W["Очень широкий узел наверху, шире всех остальных узлов этой схемы вместе взятых"] --> B --> C --> D\n    D -->|назад| C',
	"two labelled lines back on one side":
		"flowchart TD\n    A[К новому счету] --> B[Заинтересованность] --> F[Работа с возражениями] --> G[Оформление карты]\n    F -->|Подобрать другую карту| A\n    G -->|Передумал| A",
	"two loops on one node, the labelled one first":
		"flowchart LR\n    A[Ожидание ответа] -->|Повторить запрос| A\n    A --> A\n    A -->|Таймаут| B[Ошибка]\n    B --> B\n    B -->|Еще раз| B\n    C[Сосед слева] --> A\n    A --> D[Сосед справа]",
	"a fan of labelled lines that turn":
		'flowchart TD\n    C[К новому счету] -->|За границей| U[Своя карта ПЛЮС ПС UnionPay]\n    C -->|Иные регионы РФ| M[Своя карта ПЛЮС ПС МИР]\n    C -->|Свердловский, Сахалинский, Приморский, Мордовский, Орловский, Курский| R["Своя карта ПЛЮС (карта жителя)"]\n    U -->|Рассказал о карте| I[Заинтересованность]\n    M -->|Рассказал о карте| I\n    R -->|Рассказал о карте| I',
	"lines back across, nested":
		"flowchart LR\n    A[Заявка] --> B[Скоринг] --> C[Решение] --> D[Выдача]\n    C -->|Отказ, пересмотреть| B\n    D -->|Клиент вернул деньги| A\n    C -->|Нужны документы| A",
	"lines back over many ranks":
		"flowchart TD\n    A[Начало] --> B[Шаг 1] --> C[Шаг 2] --> D[Шаг 3] --> E[Шаг 4] --> F[Шаг 5] --> G[Конец]\n    G -->|Начать заново| A\n    F -->|Вернуться к шагу 2| C\n    E -->|На шаг 1| B",
	"a line back from a question across":
		"flowchart LR\n    A[Черновик] --> B{Ревью}\n    B -->|да| C[Опубликовать]\n    B -->|нет| A",
};

describe("Flowchart layout", () => {
	test.each(Object.entries({ ...BOARD_CHARTS, ...BOARD_SUBGRAPH_CHARTS, ...BOARD_STYLED_CHARTS, ...SYNTHETIC }))(
		"%s: no line through a node, no label on a node or a label",
		async (_, text) => {
			const layout = await layoutOf(text);

			expect(linesThroughNodes(layout)).toEqual([]);
			expect(labelsOnNodes(layout)).toEqual([]);
			expect(sharedLanes(layout, isBackIn(layout, text))).toEqual([]);
			expect(shortRuns(layout)).toEqual([]);
			expect(counterRuns(layout)).toEqual([]);
			expect(labelsOffLines(layout)).toEqual([]);
			expect(linesThroughLabels(layout)).toEqual([]);
			expect(linesAlongside(layout)).toEqual([]);
			expect(linesForwardStepBack(layout, text)).toEqual([]);
			expect(shortStretches(layout)).toEqual([]);
		},
	);

	test("gives a label the same stretches on a straight line and on one with a turn", async () => {
		const layout = await layoutOf(
			"flowchart TB\n    A -- подпись --> B\n    B -- подпись --> C\n    B -- подпись --> D\n    C -- подпись --> E",
		);
		const stretches = layout.edges.flatMap(labelStretches);

		expect(stretches).toHaveLength(8);
		expect(Math.min(...stretches)).toBeGreaterThanOrEqual(19.5);
		expect(Math.max(...stretches)).toBeLessThanOrEqual(22);
	});

	// 26 px from a node to the turn and from the turn to the label, 20 px from the label to the other node.
	test.each([
		["before", "flowchart TB\n    A --> B\n    A -- подпись --> C"],
		["after", "flowchart TB\n    A --> C\n    B -- подпись --> C"],
	])("a turn %s a label takes only its own room in the gap", async (_, text) => {
		const layout = await layoutOf(text);
		const [a, c] = ["A", "C"].map((id) => layout.nodes.find((node) => node.id === id));
		const label = layout.edges.find((edge) => edge.label).label;

		expect(c.y - c.height / 2 - (a.y + a.height / 2)).toBeLessThanOrEqual(2 * 26 + 20 + label.height + 5);
	});

	test.each([
		["leave", "flowchart LR\n    A --> B & C & D", (edge: FlowchartLayout["edges"][number]) => edge.points[0]],
		["reach", "flowchart LR\n    B & C & D --> A", (edge: FlowchartLayout["edges"][number]) => edge.points.at(-1)],
	])(
		"gives three lines that %s one side of a node places of their own, in the order of where they lead",
		async (_, text, endOf) => {
			const layout = await layoutOf(text);
			const others = ["B", "C", "D"].sort((a, b) => nodeOf(layout, a).y - nodeOf(layout, b).y);
			const ends = others.map((id) => endOf(layout.edges.find((edge) => edge.from === id || edge.to === id))[1]);

			expect(ends[1] - ends[0]).toBeGreaterThanOrEqual(5);
			expect(ends[2] - ends[1]).toBeGreaterThanOrEqual(5);
		},
	);

	test("keeps a chain that a line back crosses in one column", async () => {
		const layout = await layoutOf(SYNTHETIC["a chain crossed by a line back"]);
		const xs = ["C", "I", "W"].map((id) => nodeOf(layout, id).x);

		expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(1);
	});

	test("runs a line back beside the nodes level with it, not beside the widest node of the chart", async () => {
		const layout = await layoutOf(SYNTHETIC["a line back below a wide node"]);
		const back = edgeOf(layout, "D", "C");
		const lane = laneOf(back);
		const level = ["C", "D"].map((id) => boxOf(nodeOf(layout, id)));
		const beside =
			lane > nodeOf(layout, "C").x
				? Math.max(...level.map((box) => box.right))
				: Math.min(...level.map((box) => box.left));

		expect(Math.abs(lane - beside)).toBeLessThanOrEqual(Math.max(LANE_OUTSET, back.label.width / 2 + 8) + 0.5);
	});

	test("sets two lines back from one chain apart by what their labels need, or on its two sides", async () => {
		const layout = await layoutOf(SYNTHETIC["two labelled lines back on one side"]);
		const [first, second] = [edgeOf(layout, "F", "A"), edgeOf(layout, "G", "A")];
		const middle = nodeOf(layout, "A").x;
		const sameSide = Math.sign(laneOf(first) - middle) === Math.sign(laneOf(second) - middle);
		const apart = sameSide ? Math.abs(laneOf(second) - laneOf(first)) : 0;

		expect(apart).toBeLessThanOrEqual(Math.max(first.label.width, second.label.width) / 2 + 8 + 0.5);
	});

	test("brings two lines back into one side of a node at places of their own", async () => {
		const layout = await layoutOf(SYNTHETIC["two labelled lines back on one side"]);
		const [first, second] = [edgeOf(layout, "F", "A").points.at(-1), edgeOf(layout, "G", "A").points.at(-1)];

		expect(Math.hypot(first[0] - second[0], first[1] - second[1])).toBeGreaterThanOrEqual(5);
	});

	test("puts the label of a line forward in the middle of what shows of its longest upright run", async () => {
		const layout = await layoutOf(SYNTHETIC["a fan of labelled lines that turn"]);
		const misplaced = layout.edges
			.filter((edge) => edge.label)
			.map((edge) => {
				const [from, to] = segments(edge.points)
					.filter(([a, b]) => a[0] === b[0])
					.reduce((longest, run) => (runLength(run) > runLength(longest) ? run : longest));
				const [before, after] = labelStretches(edge);
				return {
					edge: `${edge.from}>${edge.to}`,
					isOnLongest: edge.label.x === from[0] && edge.label.y > from[1] && edge.label.y < to[1],
					off: Math.round(Math.abs(before - after) / 2),
				};
			})
			.filter(({ isOnLongest, off }) => !isOnLongest || off > 2);

		expect(misplaced).toEqual([]);
	});

	test.each([["lines back across, nested"], ["lines back over many ranks"]])(
		"%s: a longer line back runs outside a shorter one and crosses none of them",
		async (name) => {
			const layout = await layoutOf(SYNTHETIC[name]);
			const backs = layout.edges.filter(isBackIn(layout, SYNTHETIC[name]));
			const crossing = ([a, b]: readonly [Point, Point], [c, d]: readonly [Point, Point]) => {
				const [h, v] =
					a[1] === b[1]
						? [
								[a, b],
								[c, d],
							]
						: [
								[c, d],
								[a, b],
							];
				if (h[0][1] !== h[1][1] || v[0][0] !== v[1][0]) return false;
				const [x, y] = [v[0][0], h[0][1]];
				const inside = (value: number, p: number, q: number) =>
					value > Math.min(p, q) + 0.5 && value < Math.max(p, q) - 0.5;
				return inside(x, h[0][0], h[1][0]) && inside(y, v[0][1], v[1][1]);
			};
			const crossings = backs.flatMap((edge, index) =>
				backs
					.slice(index + 1)
					.filter((other) =>
						segments(edge.points).some((run) =>
							segments(other.points).some((otherRun) => crossing(run, otherRun)),
						),
					)
					.map((other) => `${edge.from}>${edge.to} × ${other.from}>${other.to}`),
			);

			expect(crossings).toEqual([]);
		},
	);

	test("keeps the labels of neighbouring lanes 12 px apart where they stand level", async () => {
		const layout = await layoutOf(SYNTHETIC["lines back across, nested"]);
		const labels = layout.edges
			.filter(isBackIn(layout, SYNTHETIC["lines back across, nested"]))
			.map((edge) => boxOf(edge.label));
		const tooClose = labels.flatMap((label, index) =>
			labels
				.slice(index + 1)
				.filter((other) => label.left < other.right && other.left < label.right)
				.filter((other) => Math.max(other.top - label.bottom, label.top - other.bottom) < 11.5),
		);

		expect(tooClose).toEqual([]);
	});

	test("puts every label of the copy-attachments chart on its own line", async () => {
		const layout = await layoutOf(COPY_ATTACHMENTS);
		const labelled = layout.edges.filter((edge) => edge.label);

		expect(labelled).toHaveLength(6);
		for (const edge of labelled)
			expect(
				segments(edge.points).some(([from, to]) =>
					samples(from, to).some((point) => isInside(point, boxOf(edge.label))),
				),
			).toBe(true);
	});

	test("runs a line back of a top-down chart beside every node", async () => {
		const layout = await layoutOf(SYNTHETIC["a line back past a wide node"]);
		const xs = edgeOf(layout, "C", "A").points.map(([x]) => x);
		const left = Math.min(...layout.nodes.map((node) => boxOf(node).left));
		const right = Math.max(...layout.nodes.map((node) => boxOf(node).right));

		expect(Math.min(...xs) < left || Math.max(...xs) > right).toBe(true);
	});

	test.each([
		["without a label", "flowchart TB\n    A --> B\n    A --> A"],
		["with a label", "flowchart TB\n    A --> B\n    A -->|еще| A"],
		["between neighbours", SYNTHETIC["a loop between neighbours"]],
		["between neighbours across", SYNTHETIC["a loop between neighbours across"]],
	])("draws a loop %s out and back at different points", async (_, text) => {
		const layout = await layoutOf(text);
		const loop = layout.edges.find((edge) => edge.from === edge.to);
		const [first, last] = [loop.points[0], loop.points[loop.points.length - 1]];

		expect(loop.points.length).toBeGreaterThanOrEqual(4);
		expect(Math.hypot(first[0] - last[0], first[1] - last[1])).toBeGreaterThanOrEqual(10);
		if (loop.label) expect(distanceToLine(loop.points, boxOf(loop.label))).toBeLessThanOrEqual(6);
	});

	test("wraps a label longer than 240 px into a node of 240 px", async () => {
		const layout = await layoutOf(
			'flowchart LR\n    A["Очень длинная подпись узла, которая не помещается в одну строку"] --> B',
		);
		const node = nodeOf(layout, "A");

		expect(node.text.lines.length).toBeGreaterThan(1);
		expect(node.width).toBeLessThanOrEqual(240);
	});

	// Loops between neighbours cannot spread past their node, so the second label stands beside the first.
	test("keeps the labels of two loops between neighbours apart", async () => {
		const layout = await layoutOf("flowchart TB\n    A --> B & C & D\n    C -->|раз| C\n    C -->|два| C");

		expect(linesThroughNodes(layout)).toEqual([]);
		expect(labelsOnNodes(layout)).toEqual([]);
	});

	test.each(["LR", "TB"])(
		"puts the label of a loop between neighbours in its own room, off the next rank, in %s",
		async (direction) => {
			const layout = await layoutOf(
				`flowchart ${direction}\n    X --> A\n    X --> C\n    X --> D\n    C -->|повторить через час| C\n    A --> E\n    C --> F\n    D --> G`,
			);
			const loop = edgeOf(layout, "C", "C");

			expect(labelsOnNodes(layout)).toEqual([]);
			expect(linesThroughNodes(layout)).toEqual([]);
			expect(
				loop.points.slice(1).some(([x, y], index) => {
					const [px, py] = loop.points[index];
					return samples([px, py], [x, y]).some((point) => isInside(point, boxOf(loop.label)));
				}),
			).toBe(true);
		},
	);

	test("keeps a loop with a free side next to its node", async () => {
		const layout = await layoutOf(
			"flowchart TB\n    A[Заявка] --> C[Работа]\n    C --> D[Готово] & E[В архив] & F[Отменено]\n    C -->|еще итерация| C",
		);
		const node = boxOf(nodeOf(layout, "C"));
		const loop = edgeOf(layout, "C", "C");
		const reach = Math.max(...loop.points.map(([x]) => Math.max(node.left - x, x - node.right)));

		expect(reach).toBeLessThanOrEqual(loop.label.width / 2 + 8 + 1);
	});

	test("cuts a word longer than the whole node", async () => {
		const layout = await layoutOf(`flowchart LR\n    A["${"Ы".repeat(60)}"] --> B`);
		const node = nodeOf(layout, "A");

		expect(node.width).toBeLessThanOrEqual(240);
		expect(node.text.lines.map((line) => line.map((run) => run.text).join("")).join("")).toBe("Ы".repeat(60));
	});

	test("keeps the spaces of a label as written between styled runs", async () => {
		const layout = await layoutOf('flowchart LR\n    A["<b>Шаг 1</b>: описание, <i>курсив</i>."] --> B');

		expect(nodeOf(layout, "A").text.lines.map((line) => line.map((run) => run.text).join(""))).toEqual([
			"Шаг 1: описание, курсив.",
		]);
	});

	test("lays out nodes named like object properties", async () => {
		const layout = await layoutOf("flowchart LR\n    constructor --> toString --> hasOwnProperty");

		expect(layout.nodes.map((node) => node.id)).toEqual(["constructor", "toString", "hasOwnProperty"]);
		expect(layout.edges.every((edge) => edge.points.length >= 2)).toBe(true);
	});

	test.each([
		["a parallelogram", "lean_right", "A[/Шаг/]"],
		["a reversed parallelogram", "lean_left", "A[\\Шаг\\]"],
		["a trapezoid", "trapezoid", "A[/Шаг\\]"],
		["a flag", "odd", "A>Шаг]"],
	])("starts and ends a line across the flow on the outline of %s", async (_, shape, code) => {
		const layout = await layoutOf(`flowchart LR\n    X --> ${code} --> Y`);
		const node = nodeOf(layout, "A");
		const into = edgeOf(layout, "X", "A").points.at(-1);
		const out = edgeOf(layout, "A", "Y").points[0];
		const slant = node.height / 4;

		expect(node.shape).toBe(shape);
		expect(into[0]).toBeCloseTo(node.x - node.width / 2 + slant);
		expect(out[0]).toBeCloseTo(node.x + node.width / 2 - (shape === "odd" ? 0 : slant));
	});

	test.each(["LR", "TB"])(
		"starts and ends a line along the flow on the outline of a question in %s",
		async (direction) => {
			const layout = await layoutOf(`flowchart ${direction}\n    X --> A{Шаг?} --> Y`);
			const node = nodeOf(layout, "A");
			const into = edgeOf(layout, "X", "A").points.at(-1);
			const out = edgeOf(layout, "A", "Y").points[0];
			// Across LR a line meets the rounded point, down TB the flat top and bottom.
			const [axis, half, inset] =
				direction === "LR" ? [0, node.width / 2, (QUESTION.radius * Math.SQRT2) / 4] : [1, node.height / 2, 0];
			const middle = direction === "LR" ? node.x : node.y;

			expect(into[axis]).toBeCloseTo(middle - half + inset);
			expect(out[axis]).toBeCloseTo(middle + half - inset);
		},
	);

	const linesOf = (node: FlowchartLayout["nodes"][number]) =>
		node.text.lines.map((line) => line.map((run) => run.text).join(""));

	test.each([
		["in two short lines", "Q{Файл на месте?}", ["Файл на", "месте?"]],
		["whole when it is one word", "Q{Готово?}", ["Готово?"]],
		["whole when its one word changes style", 'Q{"<b>Готово</b>?"}', ["Готово?"]],
		["in the lines its author gave it", 'Q{"Файл<br>на месте?"}', ["Файл", "на месте?"]],
	])("writes a question %s", async (_, code, lines) => {
		const layout = await layoutOf(`flowchart LR\n    ${code} --> A`);

		expect(linesOf(nodeOf(layout, "Q"))).toEqual(lines);
	});

	test("carries a word that changes style over to the next line whole", async () => {
		const layout = await layoutOf('flowchart LR\n    A["Сверить файлы в <b>подпапках</b>?"] --> B');

		expect(linesOf(nodeOf(layout, "A"))).toEqual(["Сверить файлы в", "подпапках?"]);
	});

	test("wraps a question too long for two lines as any other text", async () => {
		const question = "Есть ли в каталоге файл с тем же содержимым, что и у файла из буфера обмена?";
		const layout = await layoutOf(`flowchart LR\n    Q{${question}} --> A`);
		const lines = linesOf(nodeOf(layout, "Q"));

		expect(lines.length).toBeGreaterThan(2);
		expect(lines.join(" ")).toBe(question);
	});

	test("makes a question as wide as its text, its padding and a point on either side", async () => {
		const layout = await layoutOf("flowchart LR\n    Q{Файл на месте?} --> A");
		const node = nodeOf(layout, "Q");
		const text = "Файл на".length * FONTS.label.size * 0.6;

		expect(node.width).toBeCloseTo(text + 2 * QUESTION.padding.x + node.height);
	});

	test("keeps two lines between one pair of nodes apart", async () => {
		const layout = await layoutOf("flowchart TB\n    A --> B\n    A --> B\n    A -.-> B");
		const [first, second, third] = layout.edges.map((edge) => edge.points);

		expect(first).not.toEqual(second);
		expect(second).not.toEqual(third);
		expect(new Set(layout.edges.map((edge) => edge.points[0][0])).size).toBe(3);
		expect(layout.edges.every((edge) => edge.points.every(([x]) => x > 0 && x < layout.width))).toBe(true);
	});

	test.each(["TB", "LR", "BT"])(
		"starts and ends lines side by side on the outline of a circle in %s",
		async (direction) => {
			const layout = await layoutOf(`flowchart ${direction}\n    A((A)) --> B((B))\n    A --> B\n    A --> B`);
			const distances = layout.edges.flatMap((edge) =>
				[
					[edge.points[0], nodeOf(layout, "A")],
					[edge.points.at(-1), nodeOf(layout, "B")],
				].map(
					([[x, y], node]: [Point, FlowchartLayout["nodes"][number]]) =>
						Math.hypot(x - node.x, y - node.y) - node.width / 2,
				),
			);

			expect(new Set(layout.edges.map((edge) => edge.points[0].join())).size).toBe(3);
			for (const distance of distances) expect(Math.abs(distance)).toBeLessThan(0.5);
		},
	);

	// How far a point is from the drawn outline of a four-sided node.
	const offQuad = ([px, py]: Point, node: FlowchartLayout["nodes"][number]) => {
		const [tl, tr, br, bl] = QUADS[node.shape];
		const [left, top, slant] = [node.x - node.width / 2, node.y - node.height / 2, node.height / 2];
		const [right, bottom] = [left + node.width, top + node.height];
		const corners: Point[] = [
			[left + tl * slant, top],
			[right - tr * slant, top],
			[right - br * slant, bottom],
			[left + bl * slant, bottom],
		];
		return Math.min(
			...corners.map(([ax, ay], index) => {
				const [bx, by] = corners[(index + 1) % 4];
				const along = Math.max(
					0,
					Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)),
				);
				return Math.hypot(px - ax - along * (bx - ax), py - ay - along * (by - ay));
			}),
		);
	};

	test.each([
		["a loop", "flowchart TB\n    A[/Параллелограмм/] --> B\n    A --> A"],
		["a loop in BT", "flowchart BT\n    A[/Параллелограмм/] --> B\n    A -->|повтор| A"],
		[
			"a line back past neighbours",
			"flowchart LR\n    X --> P & A[/Параллелограмм/] & Q\n    A --> Y\n    Y --> A",
		],
		[
			"a line back past neighbours in RL",
			"flowchart RL\n    X --> P & A[\\Обратный/] & Q\n    A --> Y\n    Y --> A",
		],
	])("ends %s on a slanted outline", async (_, code) => {
		const layout = await layoutOf(code);
		const node = nodeOf(layout, "A");
		const ends = layout.edges
			.filter((edge) => edge.to === "A" && (edge.from === "A" || edge.from === "Y"))
			.flatMap((edge) => (edge.from === "A" ? [edge.points[0], edge.points.at(-1)] : [edge.points.at(-1)]));

		expect(ends.length).toBeGreaterThan(0);
		for (const end of ends) expect(offQuad(end, node)).toBeLessThan(0.5);
	});

	test("ends a line back on the outline of a flag in a bottom-up chart", async () => {
		const layout = await layoutOf("flowchart BT\n    A>Флажок] --> B\n    B --> C\n    C --> A");
		const flag = layout.nodes.find((node) => node.id === "A");
		const [x] = layout.edges.find((edge) => edge.from === "C").points.at(-1);
		// The flag is cut in on its left at mid-height, straight on its right, in whichever direction.
		const outline = [flag.x - flag.width / 2 + flag.height / 4, flag.x + flag.width / 2];

		expect(outline.some((side) => Math.abs(side - x) < 0.5)).toBe(true);
	});

	test("draws no line for ~~~ and still sets the nodes a rank apart", async () => {
		const layout = await layoutOf("flowchart LR\n    A ~~~ B");

		expect(edgeOf(layout, "A", "B").points).toEqual([]);
		expect(nodeOf(layout, "B").x).toBeGreaterThan(nodeOf(layout, "A").x);
	});

	test.each(["A ~~~|скрытая подпись| B", "A -->|скрытая подпись| B\n    linkStyle 0 stroke:transparent"])(
		"keeps the label of an invisible link between its nodes: %s",
		async (code) => {
			const layout = await layoutOf(`flowchart TB\n    ${code}`);
			const [a, b] = layout.nodes;
			const [edge] = layout.edges;

			expect(edge.points).toEqual([]);
			expect(edge.label.y > a.y + a.height / 2 && edge.label.y < b.y - b.height / 2).toBe(true);
		},
	);

	test("puts B farther for A ----> B than for A --> B", async () => {
		const short = await layoutOf("flowchart LR\n    A --> B");
		const long = await layoutOf("flowchart LR\n    A ----> B");
		const distance = (layout: FlowchartLayout) => nodeOf(layout, "B").x - nodeOf(layout, "A").x;

		expect(distance(long)).toBeGreaterThan(distance(short) + 40);
	});

	test.each([
		["BT", (layout: FlowchartLayout) => nodeOf(layout, "A").y > nodeOf(layout, "C").y],
		["RL", (layout: FlowchartLayout) => nodeOf(layout, "A").x > nodeOf(layout, "C").x],
	])("lays %s out against the flow, each line one straight run", async (direction, isTurnedOver) => {
		const layout = await layoutOf(`flowchart ${direction}\n    A --> B --> C`);

		expect(isTurnedOver(layout)).toBe(true);
		for (const edge of layout.edges) expect(edge.points).toHaveLength(2);
	});

	test("leaves room for the title above the chart", async () => {
		const layout = await layoutOf("---\ntitle: Заголовок\n---\nflowchart LR\n    A --> B");

		expect(layout.title.text).toBe("Заголовок");
		expect(Math.min(...layout.nodes.map((node) => boxOf(node).top))).toBeGreaterThan(layout.title.y);
	});
});
