import dagre from "dagre";
import withMermaid from "../withMermaid";

// app/test/__mocks__/mermaid.js stands in for mermaid everywhere else; the layout is checked on real models.
jest.unmock("mermaid");

import type { MeasureText } from "../../kit/measureText";
import BOARD_STYLED_CHARTS from "./fixtures/boardStyledCharts";
import BOARD_SUBGRAPH_CHARTS from "./fixtures/boardSubgraphCharts";
import BOARD_WHOLE_SUBGRAPH_CHARTS from "./fixtures/boardWholeSubgraphCharts";
import shortStretches from "./fixtures/shortStretches";
import getFlowchartModel, { type FlowchartModel } from "./getFlowchartModel";
import layoutFlowchart, {
	CLUSTER_PADDING,
	CLUSTER_TITLE_ROOM,
	type FlowchartLayout,
	type Point,
} from "./layoutFlowchart";

const measure: MeasureText = (text, { size }) => text.length * size * 0.6;

const layoutOf = async (text: string) => {
	const model = await withMermaid((mermaid) => getFlowchartModel(mermaid, text));
	if (!model) throw new Error(`mermaid draws it: ${text}`);
	return { model, layout: layoutFlowchart(model, measure, dagre) };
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

const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const contains = (outer: Box, inner: Box) =>
	inner.left >= outer.left - 0.5 &&
	inner.right <= outer.right + 0.5 &&
	inner.top >= outer.top - 0.5 &&
	inner.bottom <= outer.bottom + 0.5;

// A label stands wholly inside a frame or wholly outside it, 4 px clear of its border.
const crossesBorder = (label: Box, frame: Box) => {
	const room = { left: label.left - 4, top: label.top - 4, right: label.right + 4, bottom: label.bottom + 4 };
	return overlap(room, frame) && !contains(frame, room);
};

const titleOf = (cluster: FlowchartLayout["clusters"][number]): Box => {
	const frame = boxOf(cluster);
	const text = cluster.text.lines.map((line) => line.map((run) => run.text).join("")).join(" ");
	return {
		left: frame.left + 12,
		top: frame.top + 2,
		right: frame.left + 12 + measure(text, { size: 12, weight: 600 }),
		bottom: frame.top + CLUSTER_TITLE_ROOM - 2,
	};
};

const isInside = ([x, y]: Point, box: Box) =>
	x > box.left + 0.5 && x < box.right - 0.5 && y > box.top + 0.5 && y < box.bottom - 0.5;

const isOnBorder = ([x, y]: Point, box: Box) =>
	contains(box, { left: x, right: x, top: y, bottom: y }) && !isInside([x, y], box);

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

const problemsOf = (model: FlowchartModel, layout: FlowchartLayout) => {
	const problems: string[] = [];
	const frame = new Map(layout.clusters.map((cluster) => [cluster.id, cluster]));
	for (const node of layout.nodes) {
		const parent = model.nodes.find((candidate) => candidate.id === node.id).parent;
		if (parent && !contains(boxOf(frame.get(parent)), boxOf(node))) problems.push(`${node.id} outside ${parent}`);
	}
	for (const cluster of model.clusters) {
		if (cluster.parent && !contains(boxOf(frame.get(cluster.parent)), boxOf(frame.get(cluster.id))))
			problems.push(`${cluster.id} outside ${cluster.parent}`);
	}
	const siblings = model.clusters;
	siblings.forEach((cluster, index) => {
		for (const other of siblings.slice(index + 1))
			if (cluster.parent === other.parent && overlap(boxOf(frame.get(cluster.id)), boxOf(frame.get(other.id))))
				problems.push(`${cluster.id} over ${other.id}`);
	});
	const holds = (clusterId: string, nodeId: string): boolean => {
		const parent = model.nodes.find((node) => node.id === nodeId)?.parent;
		const ancestors = (id: string | undefined): string[] =>
			id ? [id, ...ancestors(model.clusters.find((cluster) => cluster.id === id)?.parent)] : [];
		return ancestors(parent).includes(clusterId);
	};
	for (const cluster of layout.clusters)
		for (const node of layout.nodes)
			if (!holds(cluster.id, node.id) && overlap(boxOf(cluster), boxOf(node)))
				problems.push(`${node.id} in the frame of ${cluster.id}`);
	for (const cluster of layout.clusters) {
		const title = titleOf(cluster);
		if (title.right > boxOf(cluster).right || title.right > layout.width)
			problems.push(`title of ${cluster.id} cut`);
		for (const node of layout.nodes)
			if (overlap(title, boxOf(node))) problems.push(`title of ${cluster.id} under ${node.id}`);
		for (const edge of layout.edges)
			if (edge.label && overlap(title, boxOf(edge.label))) problems.push(`title of ${cluster.id} under a label`);
		for (const edge of layout.edges)
			if (edge.label && crossesBorder(boxOf(edge.label), boxOf(cluster)))
				problems.push(`label of ${edge.from}>${edge.to} on the frame of ${cluster.id}`);
	}
	for (const edge of layout.edges)
		for (const node of layout.nodes) {
			if (node.id === edge.from || node.id === edge.to) continue;
			const through = edge.points
				.slice(1)
				.some((point, index) =>
					samples(edge.points[index], point).some((sample) => isInside(sample, boxOf(node))),
				);
			if (through) problems.push(`${edge.from}>${edge.to} through ${node.id}`);
		}
	return problems;
};

const SYNTHETIC = {
	"nested subgraphs":
		"flowchart TB\n    A --> B\n    subgraph outer [Снаружи]\n        B --> C\n        subgraph inner [Внутри]\n            C --> D\n        end\n    end\n    D --> E",
	"subgraphs side by side":
		"flowchart LR\n    subgraph one [Первый]\n        A --> B\n    end\n    subgraph two [Второй]\n        C --> D\n    end\n    B --> C",
	"a line back across subgraphs":
		"flowchart TB\n    subgraph one [Первый]\n        A --> B\n    end\n    subgraph two [Второй]\n        C --> D\n    end\n    B --> C\n    D -->|снова| A",
	"a subgraph turned over": "flowchart BT\n    A --> B\n    subgraph S [Группа]\n        B --> C\n    end",
	"a title wider than its nodes":
		"flowchart TB\n    subgraph S [Очень длинный заголовок рамки подграфа номер один]\n        A\n    end\n    A --> B --> C",
	"a long title across the flow":
		"flowchart LR\n    subgraph S [Очень длинный заголовок рамки подграфа номер один]\n        A\n    end\n    A --> B",
	"long titles side by side":
		"flowchart TB\n    X --> A\n    X --> B\n    subgraph S1 [Очень длинный заголовок подграфа]\n        A\n    end\n    subgraph S2 [Еще один длинный заголовок]\n        B\n    end",
	"long titles one in another":
		"flowchart TB\n    X --> A\n    subgraph O [Снаружи с длинным заголовком тоже]\n        subgraph I [Внутри очень длинный заголовок рамки]\n            A\n        end\n    end",
	"a long title over two nodes across the flow":
		"flowchart LR\n    X --> A\n    subgraph S [WWWWWWWWWWWWWWWWWWWW]\n        A --> B\n    end",
	"a long title over two nodes in RL":
		"flowchart RL\n    X --> A\n    subgraph S [WWWWWWWWWWWWWWWWWWWW]\n        A --> B\n    end",
	"long titles seven frames deep": [
		"flowchart TB",
		"    X --> A",
		...Array.from(
			{ length: 7 },
			(_, level) => `${"    ".repeat(level + 1)}subgraph S${level} [${"W".repeat(20 * (7 - level))}]`,
		),
		"                A",
		...Array.from({ length: 7 }, (_, level) => `${"    ".repeat(7 - level)}end`),
	].join("\n"),
	"a labelled line out of a subgraph":
		'flowchart LR\n    subgraph kit [Набор деталей]\n        T["Значения:<br/>шрифт, цвета, отступы"] --> A["Детали: карточка,<br/>область, заметка,<br/>подпись, линия"]\n    end\n    A --> G["Гант"]\n    A --> F["Блок-схема"]\n    A --> S["Последовательность"]\n    T -- "переменные CSS" --> M["Макет Salt"]',
	"a subgraph of its own direction":
		"flowchart TB\n    X --> Y\n    subgraph S [Слева направо]\n        direction LR\n        a --> b --> c\n    end",
};

const WHOLE_SUBGRAPH_LINES = {
	...BOARD_WHOLE_SUBGRAPH_CHARTS,
	"a line into a subgraph": "flowchart TB\n    X --> S\n    subgraph S [Группа]\n        a --> b\n    end",
	"a line out of a subgraph": "flowchart TB\n    S --> X\n    subgraph S [Группа]\n        a --> b\n    end",
	"a labelled line between subgraphs":
		'flowchart LR\n    S -- "подпись" --> T\n    subgraph S [Первый]\n        a\n    end\n    subgraph T [Второй]\n        b\n    end',
	"a line past a subgraph between two others":
		"flowchart TB\n    S --> T\n    T --> U\n    S --> U\n    subgraph S [Первый]\n        a\n    end\n    subgraph T [Второй]\n        b\n    end\n    subgraph U [Третий]\n        c\n    end",
	"a line back to a subgraph":
		'flowchart LR\n    X --> S\n    S --> Y\n    Y -- "снова" --> S\n    subgraph S [Группа]\n        a\n    end',
	"a line into a subgraph turned over":
		"flowchart BT\n    X --> S\n    subgraph S [Группа]\n        a --> b\n    end",
	"a line out of a subgraph from right to left":
		"flowchart RL\n    S --> X\n    subgraph S [Группа]\n        a --> b\n    end",
	"a line into a subgraph in a subgraph":
		"flowchart TB\n    X --> I\n    subgraph O [Снаружи]\n        b\n        subgraph I [Внутри]\n            a\n        end\n    end",
	"a line from a subgraph to a node next to it":
		"flowchart TB\n    subgraph O [Снаружи]\n        I --> b\n        subgraph I [Внутри]\n            a\n        end\n    end",
	"a line into a subgraph another line crosses":
		"flowchart TB\n    X --> S\n    subgraph S [Группа]\n        a --> b\n    end\n    b --> Y",
	"a labelled line out of a subgraph another line crosses":
		'flowchart LR\n    X --> a\n    S -- "подпись" --> Y\n    subgraph S [Группа]\n        a --> b\n    end',
	"a labelled line into a subgraph another line crosses, turned over":
		'flowchart BT\n    X -- "подпись" --> S\n    subgraph S [Группа]\n        a --> b\n    end\n    b --> Y',
	"a line back into a subgraph another line crosses":
		'flowchart LR\n    b --> Y\n    Y -- "снова" --> S\n    subgraph S [Группа]\n        a --> b\n    end',
};

const LINES_WITHIN_A_SUBGRAPH = {
	"from a subgraph to its first node": "flowchart TB\n    S --> a\n    subgraph S [Группа]\n        a --> b\n    end",
	"from a subgraph to its last node": "flowchart TB\n    S --> b\n    subgraph S [Группа]\n        a --> b\n    end",
	"from a node to its subgraph": "flowchart TB\n    a --> S\n    subgraph S [Группа]\n        a --> b\n    end",
	"with a label": 'flowchart TB\n    S -- "подпись" --> a\n    subgraph S [Группа]\n        a --> b\n    end',
	"with a label, turned over, to the frame":
		'flowchart BT\n    b -- "подпись" --> S\n    subgraph S [Группа]\n        a --> b\n    end',
	"from left to right": "flowchart LR\n    S --> a\n    b --> S\n    subgraph S [Группа]\n        a --> b\n    end",
	"turned over":
		'flowchart BT\n    S --> a\n    b -- "подпись" --> S\n    subgraph S [Группа]\n        a --> b\n    end',
	"from right to left": "flowchart RL\n    S --> a\n    b --> S\n    subgraph S [Группа]\n        a --> b\n    end",
	"from a subgraph to one inside it":
		"flowchart TB\n    O --> I\n    subgraph O [Снаружи]\n        b\n        subgraph I [Внутри]\n            a\n        end\n    end",
	"from a subgraph inside to the one around it":
		"flowchart TB\n    I --> O\n    subgraph O [Снаружи]\n        b\n        subgraph I [Внутри]\n            a\n        end\n    end",
	"to a node under a row of nodes":
		"flowchart TB\n    S --> d\n    subgraph S [Группа]\n        a --> d\n        b --> d\n        c --> d\n    end",
	"from a node over a row of nodes":
		"flowchart TB\n    d --> S\n    subgraph S [Группа]\n        d --> a\n        d --> b\n        d --> c\n    end",
	"to a node after a column of nodes":
		"flowchart LR\n    S --> d\n    subgraph S [Группа]\n        a --> m --> d\n        b --> d\n        c --> e --> d\n    end",
	"from a node before a column of nodes":
		"flowchart LR\n    d --> S\n    subgraph S [Группа]\n        d --> m --> a\n        d --> b\n        d --> e --> c\n    end",
	"with nodes in the row a port would take, to the frame":
		'flowchart BT\n    subgraph S0 [Группа 0]\n        n0x0["Узел n0x0"]\n        n0x1["Узел n0x1"]\n        n0x2["Узел n0x2"]\n    end\n    subgraph S1 [Группа 1]\n        n1x0["Узел n1x0"]\n    end\n    n0x0 ==> S0\n    n0x2 ==> S0',
	"with nodes in the row a port would take, from the frame":
		'flowchart TB\n    subgraph S0 [Группа 0]\n        n0x0["Узел n0x0"]\n        n0x1["Узел n0x1"]\n        n0x2["Узел n0x2"]\n    end\n    subgraph S1 [Группа 1]\n        n1x0["Узел n1x0"]\n    end\n    S0 ==> n0x0\n    S0 ==> n0x2',
	"next to a line from outside":
		"flowchart TB\n    X --> S\n    S --> a\n    subgraph S [Группа]\n        a --> b\n    end",
	"next to a line crossing the frame":
		"flowchart LR\n    X --> a\n    S --> b\n    subgraph S [Группа]\n        a --> b\n    end",
};

const LOOPS_ON_A_SUBGRAPH = {
	"a subgraph no line crosses": "flowchart TB\n    S --> S\n    subgraph S [Группа]\n        a\n    end",
	"a subgraph a line crosses":
		'flowchart LR\n    X --> a\n    S -- "снова" --> S\n    subgraph S [Группа]\n        a --> b\n    end',
	"a subgraph a line crosses, turned over":
		"flowchart BT\n    X --> a\n    S --> S\n    subgraph S [Группа]\n        a --> b\n    end",
};

const runsThrough = (points: Point[], box: Box) =>
	points.slice(1).some((point, index) => samples(points[index], point).some((sample) => isInside(sample, box)));

describe("Flowchart subgraphs", () => {
	test("keeps user nodes and subgraphs with IDs that match port IDs", async () => {
		const { layout } = await layoutOf(
			"flowchart TB\nsubgraph S\nA\nend\nS --> A\nA --> S\nport:0[Colliding node]\nB --> port:0\nsubgraph port:1 [Colliding frame]\nC\nend",
		);

		expect(layout.nodes.map(({ id }) => id).sort()).toEqual(["A", "B", "C", "port:0"]);
		expect(layout.clusters.map(({ id }) => id).sort()).toEqual(["S", "port:1"]);
		expect(layout.edges.map(({ from, to }) => [from, to])).toEqual([
			["S", "A"],
			["A", "S"],
			["B", "port:0"],
		]);
	});

	test.each(Object.entries(LINES_WITHIN_A_SUBGRAPH))(
		"a line within a subgraph, %s: nodes in their frames, frames apart, titles clear, no line through a node",
		async (_, text) => {
			const { model, layout } = await layoutOf(text);

			expect(problemsOf(model, layout)).toEqual([]);
		},
	);

	test.each(Object.entries(LINES_WITHIN_A_SUBGRAPH))(
		"a line within a subgraph, %s: runs from the frame to what the frame holds, clear of its title",
		async (_, text) => {
			const { model, layout } = await layoutOf(text);
			const frames = new Map(layout.clusters.map((cluster) => [cluster.id, cluster]));
			const parents = new Map([...model.nodes, ...model.clusters].map((item) => [item.id, item.parent]));
			const isWithin = (id: string, frame: string): boolean => {
				const parent = parents.get(id);
				return parent === frame || (!!parent && isWithin(parent, frame));
			};
			const lines = model.edges.filter(({ from, to }) => isWithin(to, from) || isWithin(from, to));
			const problems = lines.flatMap((line) => {
				const name = `${line.from}>${line.to}`;
				const edge = layout.edges.find(({ from, to }) => from === line.from && to === line.to);
				if (!edge) return [`${name} is not drawn as written`];
				const [outer, onFrame] = isWithin(line.to, line.from)
					? [line.from, edge.points[0]]
					: [line.to, edge.points[edge.points.length - 1]];
				const inner = isWithin(line.to, line.from) ? line.to : line.from;
				const onInner = onFrame === edge.points[0] ? edge.points[edge.points.length - 1] : edge.points[0];
				const box = boxOf(layout.nodes.find((node) => node.id === inner) ?? frames.get(inner));
				return [
					...(isOnBorder(onFrame, boxOf(frames.get(outer)))
						? []
						: [`${name} starts off the frame of ${outer}`]),
					...(isOnBorder(onInner, box) ? [] : [`${name} ends off ${inner}`]),
					...(runsThrough(edge.points, titleOf(frames.get(outer)))
						? [`${name} over the title of ${outer}`]
						: []),
				];
			});

			expect(lines.length).toBeGreaterThan(0);
			expect(problems).toEqual([]);
		},
	);

	test.each(Object.entries(LINES_WITHIN_A_SUBGRAPH))(
		"a line within a subgraph, %s: a label stands on its line, and only what the author wrote is drawn",
		async (_, text) => {
			const { model, layout } = await layoutOf(text);
			const apart = layout.edges
				.filter((edge) => edge.label && !runsThrough(edge.points, boxOf(edge.label)))
				.map((edge) => `${edge.from}>${edge.to}`);

			expect(apart).toEqual([]);
			expect(layout.nodes.map((node) => node.id).sort()).toEqual(model.nodes.map((node) => node.id).sort());
			expect(layout.edges).toHaveLength(model.edges.length);
		},
	);

	test.each([
		'flowchart RL\n    subgraph S0 [Группа 0]\n        n0x0["Узел n0x0"]\n    end\n    subgraph S1 [Группа 1]\n        n1x0 --> n1x1\n    end\n    n0x0 -.->|"да"| n1x1\n    n0x0 ==>|"подпись линии"| n1x1',
		'flowchart RL\n    subgraph S0 [Группа 0]\n        n0x1["Узел n0x1"]\n        n0x2["Узел n0x2"]\n        n0x0 --> n0x1\n    end\n    subgraph S1 [Группа 1]\n        n1x0["Узел n1x0"]\n    end\n    n0x0 ==> n1x0\n    n0x2 ==>|"да"| n0x2',
		'flowchart RL\n    subgraph S0 [Группа 0]\n        n0x0 --> n0x1\n    end\n    subgraph S1 [Группа 1]\n        n1x0["Узел n1x0"]\n        n1x1["Узел n1x1"]\n    end\n    n1x1 --> n1x0\n    n0x0 --> n1x1\n    n1x0 -.->|"подпись линии"| n1x0',
		'flowchart LR\n    subgraph S0 [Группа 0]\n        n0x1["Узел n0x1"]\n    end\n    subgraph S1 [Группа 1]\n        n1x0["Узел n1x0"]\n        n1x1["Узел n1x1"]\n    end\n    n0x1 ==> n1x0\n    n1x1 --> n0x1\n    n1x1 -.->|"подпись линии"| n1x1',
	])("keeps frames apart where a label and a title band meet: %s", async (text) => {
		const { model, layout } = await layoutOf(text);
		const frames = layout.clusters.map((cluster) => ({ cluster, box: boxOf(cluster) }));
		const met = frames.flatMap(({ cluster, box }, index) =>
			frames
				.slice(index + 1)
				.filter(
					(other) =>
						model.clusters.find((item) => item.id === cluster.id).parent ===
							model.clusters.find((item) => item.id === other.cluster.id).parent &&
						overlap(box, other.box),
				)
				.map((other) => `${cluster.id} over ${other.cluster.id}`),
		);

		expect(met).toEqual([]);
	});

	test.each([
		[
			"at the top of a frame, across a flow from left to right",
			'flowchart LR\n    subgraph S [Группа]\n        a["Узел"]\n    end\n    a -->|"подпись линии"| a\n    a --> b',
		],
		[
			"at the side of a frame, across a flow from top to bottom",
			'flowchart TB\n    subgraph S [Группа]\n        a["Узел"]\n        a --> c["Другой"]\n    end\n    a -->|"подпись линии"| a',
		],
		[
			"next to a node of its row",
			'flowchart TB\n    subgraph S [Группа]\n        a["Узел"]\n        b["Другой"]\n    end\n    a -->|"подпись линии"| a',
		],
		[
			"turned over",
			'flowchart BT\n    subgraph S [Группа]\n        a["Узел"]\n    end\n    a -->|"подпись линии"| a',
		],
	])("keeps the label of a loop inside the frame round its node: %s", async (_, text) => {
		const { model, layout } = await layoutOf(text);
		const loop = layout.edges.find(({ from, to }) => from === "a" && to === "a");

		expect(problemsOf(model, layout)).toEqual([]);
		expect(runsThrough(loop.points, boxOf(loop.label))).toBe(true);
	});

	test.each([
		[
			"into a subgraph",
			'flowchart TB\n    subgraph S [Группа]\n        a["Узел"]\n    end\n    X -->|"подпись линии"| S\n    S --> a',
			"X",
		],
		[
			"into a subgraph turned over",
			'flowchart BT\n    subgraph S [Группа]\n        a["Узел"]\n        b["Другой"]\n    end\n    S --> b\n    X -->|"подпись линии"| S',
			"X",
		],
		[
			"out of a subgraph",
			'flowchart TB\n    subgraph S [Группа]\n        a["Узел"]\n    end\n    a --> S\n    S -->|"подпись линии"| X',
			"S",
		],
	])("stands a node before the row a port takes, so a labelled line %s still shows", async (_, text, from) => {
		const { model, layout } = await layoutOf(text);
		const line = layout.edges.find((edge) => edge.from === from && edge.label);
		const length = line.points
			.slice(1)
			.reduce(
				(sum, point, index) =>
					sum + Math.hypot(point[0] - line.points[index][0], point[1] - line.points[index][1]),
				0,
			);

		expect(problemsOf(model, layout)).toEqual([]);
		expect(length).toBeGreaterThan(line.label.height + 16);
	});

	test.each(Object.entries({ ...BOARD_SUBGRAPH_CHARTS, ...BOARD_WHOLE_SUBGRAPH_CHARTS, ...LINES_WITHIN_A_SUBGRAPH }))(
		"%s: every stretch of a line keeps one length",
		async (_, text) => {
			const { layout } = await layoutOf(text);

			expect(shortStretches(layout)).toEqual([]);
		},
	);

	test("keeps a label off the frame a line crosses", async () => {
		const { model, layout } = await layoutOf(
			'flowchart BT\n    subgraph S0 [Группа 0]\n        n0x0["Узел n0x0"]\n    end\n    n0x0 -->|"да"| f0\n    f0 ==> f0\n    f0 ==> f0',
		);

		expect(problemsOf(model, layout)).toEqual([]);
	});

	test("keeps frames, titles and the label of a loop apart on board/epic/scheduled-publish", async () => {
		const { model, layout } = await layoutOf(
			"flowchart LR\n  subgraph Клиент\n    P[MergeRequestPanel] -->|EnterpriseApi| S\n    P -->|после sync: done → закрыть MR| P\n  end\n  subgraph GES\n    S[enterprise/schedule: health · set · get · cancel] --> T[(scheduled_publications)]\n    R[ScheduledPublishWorker, тик 30 с] --> T\n    R --> N[движок уведомлений: изменения, оповещение, отказ]\n    S & R --> Y[парсер open.yaml]\n  end\n  R -->|REST, GIT_SERVER_TOKEN| L[GitLab: open.yaml · commits · MR · merge · compare]",
		);

		expect(problemsOf(model, layout)).toEqual([]);
	});

	test("takes a loop on a subgraph to the side where nothing else stands", async () => {
		const { model, layout } = await layoutOf(
			'flowchart RL\n    subgraph S0 [Группа 0]\n        direction LR\n        n0x0["Узел n0x0"]\n        n0x1["Узел n0x1"]\n    end\n    subgraph S1 [Группа 1]\n        n1x0["Узел n1x0"]\n        n1x1["Узел n1x1"]\n        n1x0 --> n1x1\n    end\n    S1 -->|"подпись линии"| S1\n    S0 -.-> n1x1',
		);

		expect(problemsOf(model, layout)).toEqual([]);
	});

	test.each(Object.entries(LOOPS_ON_A_SUBGRAPH))(
		"a loop on %s: both ends stand on the frame, the line stays outside it",
		async (_, text) => {
			const { model, layout } = await layoutOf(text);
			const frame = boxOf(layout.clusters.find((cluster) => cluster.id === "S"));
			const loop = layout.edges.find(({ from, to }) => from === "S" && to === "S");

			expect(problemsOf(model, layout)).toEqual([]);
			expect(isOnBorder(loop.points[0], frame)).toBe(true);
			expect(isOnBorder(loop.points[loop.points.length - 1], frame)).toBe(true);
			expect(runsThrough(loop.points, frame)).toBe(false);
			if (loop.label) expect(runsThrough(loop.points, boxOf(loop.label))).toBe(true);
		},
	);

	test.each(
		Object.entries({ ...BOARD_SUBGRAPH_CHARTS, ...BOARD_STYLED_CHARTS, ...SYNTHETIC, ...WHOLE_SUBGRAPH_LINES }),
	)("%s: nodes in their frames, frames apart, titles clear, no line through a node", async (_, text) => {
		const { model, layout } = await layoutOf(text);

		expect(problemsOf(model, layout)).toEqual([]);
	});

	test.each(
		Object.entries({ ...BOARD_SUBGRAPH_CHARTS, ...BOARD_STYLED_CHARTS, ...SYNTHETIC, ...WHOLE_SUBGRAPH_LINES }),
	)("%s: every frame stands 20 px round what it holds, and its title's band above", async (_, text) => {
		const { model, layout } = await layoutOf(text);
		const gaps = layout.clusters.map((frame) => {
			const outer = boxOf(frame);
			const held = [
				...layout.nodes.filter((node) => model.nodes.find((item) => item.id === node.id).parent === frame.id),
				...layout.clusters.filter(
					(other) => model.clusters.find((item) => item.id === other.id).parent === frame.id,
				),
			]
				.map(boxOf)
				.concat(
					layout.edges
						.flatMap((edge) => (edge.label ? [boxOf(edge.label)] : []))
						.filter((label) => contains(outer, label)),
				);
			const sides = Math.min(
				Math.min(...held.map((box) => box.left)) - outer.left,
				outer.right - Math.max(...held.map((box) => box.right)),
			);
			return {
				frame: frame.id,
				top: Math.round(Math.min(...held.map((box) => box.top)) - outer.top),
				bottom: Math.round(outer.bottom - Math.max(...held.map((box) => box.bottom))),
				sides: sides >= CLUSTER_PADDING - 0.5,
			};
		});

		expect(gaps).toEqual(
			gaps.map(({ frame }) => ({ frame, top: CLUSTER_TITLE_ROOM, bottom: CLUSTER_PADDING, sides: true })),
		);
	});

	test.each(Object.entries(WHOLE_SUBGRAPH_LINES))(
		"%s: a line to a whole subgraph stops on its frame",
		async (_, text) => {
			const { model, layout } = await layoutOf(text);
			const frames = new Map(layout.clusters.map((cluster) => [cluster.id, boxOf(cluster)]));
			const lines = model.edges.filter((line) => frames.has(line.from) || frames.has(line.to));
			const problems = lines
				.filter((line) => line.stroke !== "invisible")
				.flatMap((line) => {
					const name = `${line.from}>${line.to}`;
					const same = (edge: { from: string; to: string }) => edge.from === line.from && edge.to === line.to;
					const drawn = layout.edges.filter(same);
					if (drawn.length !== model.edges.filter(same).length) return [`${name} is not drawn as written`];
					return drawn.flatMap((edge) =>
						[
							{ id: line.from, end: edge.points[0] },
							{ id: line.to, end: edge.points[edge.points.length - 1] },
						].flatMap(({ id, end }) => {
							const frame = frames.get(id);
							if (!frame) return [];
							const inside = edge.points
								.slice(1)
								.some((point, index) =>
									samples(edge.points[index], point).some((sample) => isInside(sample, frame)),
								);
							return [
								...(isOnBorder(end, frame) ? [] : [`${name} ends off the frame of ${id}`]),
								...(inside ? [`${name} runs inside the frame of ${id}`] : []),
							];
						}),
					);
				});

			expect(lines.length).toBeGreaterThan(0);
			expect(problems).toEqual([]);
		},
	);

	test.each(["TB", "BT", "LR", "RL"])(
		"gives three loops on a crossed subgraph their own lanes in %s",
		async (direction) => {
			const { layout } = await layoutOf(
				`flowchart ${direction}\n    subgraph S\n        a --> b\n    end\n    X --> a\n    S -->|one| S\n    S -->|two| S\n    S -->|six| S`,
			);
			const frame = boxOf(layout.clusters.find((cluster) => cluster.id === "S"));
			const loops = layout.edges.filter((edge) => edge.from === "S" && edge.to === "S");

			expect(loops).toHaveLength(3);
			for (const [index, loop] of loops.entries()) {
				expect(isOnBorder(loop.points[0], frame)).toBe(true);
				expect(isOnBorder(loop.points.at(-1), frame)).toBe(true);
				for (const other of loops.slice(index + 1))
					expect(overlap(boxOf(loop.label), boxOf(other.label))).toBe(false);
			}
		},
	);

	test.each([
		[
			"a subgraph written first",
			"flowchart LR\n    subgraph M [Месяц]\n        a\n    end\n    M --> R\n    R --> U\n    U --> M",
			["M", "R", "U"],
		],
		[
			"subgraphs in the order they are written",
			"flowchart LR\n    subgraph S [Первый]\n        a\n    end\n    subgraph T [Второй]\n        b\n    end\n    S --> T\n    T --> S",
			["S", "T"],
		],
		[
			"a node written first",
			"flowchart LR\n    R --> M\n    M --> R\n    subgraph M [Месяц]\n        a\n    end",
			["R", "M"],
		],
	])("starts a cycle through a subgraph where the code does: %s", async (_, text, order) => {
		const { layout } = await layoutOf(text);
		const placed = [...layout.nodes, ...layout.clusters];
		const lefts = order.map((id) => boxOf(placed.find((item) => item.id === id)).left);

		expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
	});

	test("keeps a label off the frame it does not stand in", async () => {
		const { model, layout } = await layoutOf(
			'flowchart RL\n    subgraph S0 [Группа 0]\n        n0["Узел n0"]\n        n1["Узел n1"]\n        n0 --> n1\n    end\n    f0 -->|"подпись линии"| n1\n    f0 ==>|"очень длинная подпись этой линии"| S0',
		);

		expect(problemsOf(model, layout)).toEqual([]);
	});

	test.each(Object.entries(WHOLE_SUBGRAPH_LINES))("%s: a label stands on its line", async (_, text) => {
		const { layout } = await layoutOf(text);
		const apart = layout.edges
			.filter((edge) => edge.label && edge.points.length)
			.filter((edge) => {
				const label = boxOf(edge.label);
				return !edge.points
					.slice(1)
					.some((point, index) =>
						samples(edge.points[index], point).some((sample) => isInside(sample, label)),
					);
			})
			.map((edge) => `${edge.from}>${edge.to}`);

		expect(apart).toEqual([]);
	});

	test("leads a line past a subgraph that stands between its ends", async () => {
		const { layout } = await layoutOf(WHOLE_SUBGRAPH_LINES["a line past a subgraph between two others"]);
		const between = boxOf(layout.clusters.find((cluster) => cluster.id === "T"));
		const line = layout.edges.find((edge) => edge.from === "S" && edge.to === "U");
		const through = line.points
			.slice(1)
			.some((point, index) => samples(line.points[index], point).some((sample) => isInside(sample, between)));

		expect(through).toBe(false);
	});

	test("keeps the direction a subgraph names when a line reaches it as a whole", async () => {
		const { layout } = await layoutOf(
			"flowchart TB\n    X --> S\n    subgraph S [Группа]\n        direction LR\n        a --> b --> c\n    end",
		);
		const [a, b, c] = ["a", "b", "c"].map((id) => layout.nodes.find((node) => node.id === id));

		expect([a.y, b.y]).toEqual([c.y, c.y]);
		expect(a.x < b.x && b.x < c.x).toBe(true);
	});

	test("takes the direction of the chart for a subgraph a line reaches as a whole and names none", async () => {
		const { layout } = await layoutOf(WHOLE_SUBGRAPH_LINES["a line into a subgraph"]);
		const [a, b] = ["a", "b"].map((id) => layout.nodes.find((node) => node.id === id));

		expect(a.y < b.y).toBe(true);
	});

	test("takes the direction of the chart for a subgraph both reached as a whole and crossed", async () => {
		const { layout } = await layoutOf(
			"flowchart TB\n    X --> S\n    b --> Y\n    subgraph S [Группа]\n        direction LR\n        a --> b\n    end",
		);
		const [a, b] = ["a", "b"].map((id) => layout.nodes.find((node) => node.id === id));

		expect(a.y < b.y).toBe(true);
	});

	test("keeps the direction of a subgraph no line crosses", async () => {
		const { layout } = await layoutOf(SYNTHETIC["a subgraph of its own direction"]);
		const [a, b, c] = ["a", "b", "c"].map((id) => layout.nodes.find((node) => node.id === id));

		expect([a.y, b.y]).toEqual([c.y, c.y]);
		expect(a.x < b.x && b.x < c.x).toBe(true);
	});

	test("takes the direction of the chart for a subgraph a line crosses", async () => {
		const { layout } = await layoutOf(
			"flowchart TB\n    X --> a\n    subgraph S [Группа]\n        direction LR\n        a --> b --> c\n    end",
		);
		const [a, b, c] = ["a", "b", "c"].map((id) => layout.nodes.find((node) => node.id === id));

		expect(a.y < b.y && b.y < c.y).toBe(true);
	});

	test.each([
		["flowchart TB", "LR"],
		["flowchart LR", "TB"],
		["flowchart BT", "TB"],
	])("lays out a subgraph no line crosses of %s across it, as mermaid does", async (header, inside) => {
		const { layout } = await layoutOf(
			`${header}\n    X --> Y\n    subgraph S [Группа]\n        a --> b --> c\n    end`,
		);
		const [a, b, c] = ["a", "b", "c"].map((id) => layout.nodes.find((node) => node.id === id));
		const along = inside === "LR" ? (node: typeof a) => node.x : (node: typeof a) => node.y;
		const across = inside === "LR" ? (node: typeof a) => node.y : (node: typeof a) => node.x;

		expect([across(a), across(b)]).toEqual([across(c), across(c)]);
		expect(along(a) < along(b) && along(b) < along(c)).toBe(true);
	});

	test("gives the lines of a subgraph laid out apart ids of their own", async () => {
		const { layout } = await layoutOf(SYNTHETIC["a subgraph of its own direction"]);
		const ids = layout.edges.map((edge) => edge.id);

		expect(new Set(ids).size).toBe(ids.length);
	});

	test("frames a subgraph of its own direction with room for its title", async () => {
		const { layout } = await layoutOf(SYNTHETIC["a subgraph of its own direction"]);
		const frame = boxOf(layout.clusters.find((cluster) => cluster.id === "S"));
		const top = Math.min(...layout.nodes.filter((node) => "abc".includes(node.id)).map((node) => boxOf(node).top));

		expect(top - frame.top).toBeGreaterThanOrEqual(CLUSTER_PADDING - 0.5);
	});

	test("lists the outer frame before the inner one", async () => {
		const { layout } = await layoutOf(SYNTHETIC["nested subgraphs"]);

		expect(layout.clusters.map((cluster) => cluster.id)).toEqual(["outer", "inner"]);
	});
});
