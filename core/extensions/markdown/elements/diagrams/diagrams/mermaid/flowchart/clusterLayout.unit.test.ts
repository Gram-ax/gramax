import dagre from "dagre";
import withMermaid from "../withMermaid";

// app/test/__mocks__/mermaid.js stands in for mermaid everywhere else; the layout is checked on real models.
jest.unmock("mermaid");

import type { MeasureText } from "../../kit/measureText";
import BOARD_STYLED_CHARTS from "./fixtures/boardStyledCharts";
import BOARD_SUBGRAPH_CHARTS from "./fixtures/boardSubgraphCharts";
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

describe("Flowchart subgraphs", () => {
	test.each(Object.entries({ ...BOARD_SUBGRAPH_CHARTS, ...BOARD_STYLED_CHARTS, ...SYNTHETIC }))(
		"%s: nodes in their frames, frames apart, titles clear, no line through a node",
		async (_, text) => {
			const { model, layout } = await layoutOf(text);

			expect(problemsOf(model, layout)).toEqual([]);
		},
	);

	test.each(Object.entries({ ...BOARD_SUBGRAPH_CHARTS, ...BOARD_STYLED_CHARTS, ...SYNTHETIC }))(
		"%s: every frame stands 20 px round what it holds, and its title's band above",
		async (_, text) => {
			const { model, layout } = await layoutOf(text);
			const gaps = layout.clusters.map((frame) => {
				const outer = boxOf(frame);
				const held = [
					...layout.nodes.filter(
						(node) => model.nodes.find((item) => item.id === node.id).parent === frame.id,
					),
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
		},
	);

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
