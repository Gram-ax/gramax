import dagre from "dagre";
import ReactDOMServer from "react-dom/server";
import { arrowHead } from "../../kit/geometry";
import type { MeasureText } from "../../kit/measureText";
import { CYLINDER_CAP } from "../../kit/tokens";
import FlowchartSvg from "./FlowchartSvg";
import type { FlowchartEdge, FlowchartLine, FlowchartModel, FlowchartNode, FlowchartShape } from "./getFlowchartModel";
import layoutFlowchart, { MARGIN } from "./layoutFlowchart";

const measure: MeasureText = (text, { size }) => text.length * size * 0.6;

const node = (
	id: string,
	shape: FlowchartShape = "rect",
	label: FlowchartLine[] = [[{ text: id }]],
): FlowchartNode => ({
	id,
	shape,
	label,
});

const edge = (from: string, to: string, ends: Partial<FlowchartEdge> = {}): FlowchartEdge => ({
	from,
	to,
	label: [],
	start: "none",
	end: "arrow",
	stroke: "normal",
	minlen: 1,
	...ends,
});

const draw = (model: Partial<FlowchartModel>) => {
	const svg = ReactDOMServer.renderToStaticMarkup(
		<FlowchartSvg
			layout={layoutFlowchart(
				{ direction: "LR", nodes: [], clusters: [], edges: [], ...model } as FlowchartModel,
				measure,
				dagre,
			)}
		/>,
	);
	return { svg, root: new DOMParser().parseFromString(svg, "image/svg+xml").documentElement };
};

const shapeOf = (root: Element, id: string) => root.querySelector(`[data-flowchart-node="${id}"]`);

describe("Flowchart picture", () => {
	test("is a native diagram no wider than its layout", () => {
		const { svg, root } = draw({ nodes: [node("A"), node("B")], edges: [edge("A", "B")] });
		const width = Number(root.getAttribute("viewBox").split(" ")[2]);

		expect(svg).toMatch(/^<svg\b[^>]*\sdata-gx-diagram="flowchart"/);
		expect(root.getAttribute("data-qa")).toBe("flowchart");
		expect(root.getAttribute("style")).toBe(`max-width:${width}px`);
	});

	test("draws every shape with its own outline", () => {
		const shapes: FlowchartShape[] = [
			"rect",
			"round",
			"subroutine",
			"stadium",
			"diamond",
			"hexagon",
			"cylinder",
			"circle",
			"doublecircle",
			"odd",
			"lean_right",
			"lean_left",
			"trapezoid",
			"inv_trapezoid",
		];
		const { root } = draw({ nodes: shapes.map((shape) => node(shape, shape)) });
		const rect = (id: string) => shapeOf(root, id).querySelector("rect");
		const points = (id: string) => shapeOf(root, id).querySelector("polygon").getAttribute("points").split(" ");

		expect(Number(rect("stadium").getAttribute("rx"))).toBe(Number(rect("stadium").getAttribute("height")) / 2);
		expect(shapeOf(root, "diamond").querySelector("path.gx-card").getAttribute("d").match(/Q/g)).toHaveLength(6);
		expect(Number(rect("rect").getAttribute("rx"))).toBe(8);
		expect(shapeOf(root, "subroutine").querySelector(".gx-card-rim").getAttribute("d")).toMatch(
			/^M[^M]+V[^M]+M[^M]+V/,
		);
		expect(points("hexagon")).toHaveLength(6);
		expect(points("odd")).toHaveLength(5);
		for (const id of ["lean_right", "lean_left", "trapezoid", "inv_trapezoid"]) expect(points(id)).toHaveLength(4);
		expect(
			new Set(["lean_right", "lean_left", "trapezoid", "inv_trapezoid"].map((id) => points(id).join())),
		).toHaveProperty("size", 4);
		expect(shapeOf(root, "cylinder").querySelector("path").getAttribute("d").match(/A/g)).toHaveLength(2);
		// The text of a cylinder sits in the middle of its face, under the near edge of its top, as the kit says.
		const cylinder = shapeOf(root, "cylinder");
		const body = cylinder.querySelector("path").getAttribute("d");
		const top = Number(body.match(/^M[\d.]+ ([\d.]+)/)[1]) - CYLINDER_CAP;
		const bottom = Number(body.match(/V([\d.]+)/)[1]) + CYLINDER_CAP;
		expect(Number(cylinder.querySelector("text tspan").getAttribute("y"))).toBeCloseTo(
			(top + bottom) / 2 + CYLINDER_CAP,
		);
		expect(shapeOf(root, "circle").querySelectorAll("circle")).toHaveLength(1);
		expect(shapeOf(root, "doublecircle").querySelectorAll("circle")).toHaveLength(2);
	});

	test("outlines the bars of a subroutine and the inner ring of a double circle as their body", () => {
		const paint = { tone: "green", dashed: true, thick: true } as const;
		const { root } = draw({
			nodes: [
				{ ...node("S", "subroutine"), paint },
				{ ...node("D", "doublecircle"), paint },
			],
		});

		for (const id of ["S", "D"])
			expect(shapeOf(root, id).querySelector(".gx-card-rim").getAttribute("class")).toBe(
				"gx-card gx-tone-green gx-dashed gx-thick gx-card-rim",
			);
	});

	test("marks each end of a line as written", () => {
		const { root } = draw({
			nodes: ["A", "B", "C", "D", "E"].map((id) => node(id)),
			edges: [
				edge("A", "B"),
				edge("A", "C", { end: "circle" }),
				edge("A", "D", { end: "cross" }),
				edge("A", "E", { start: "arrow", end: "arrow", stroke: "dotted" }),
			],
		});
		const heads = (to: string) =>
			[...root.querySelectorAll(`[data-flowchart-edge="A>${to}"] path:not(.gx-edge)`)].map((head) =>
				head.getAttribute("class"),
			);

		expect(heads("B")).toEqual(["gx-edge-head"]);
		expect(heads("C")).toEqual(["gx-edge-head gx-edge-head-circle"]);
		expect(heads("D")).toEqual(["gx-edge-head"]);
		expect(root.querySelector('[data-flowchart-edge="A>D"] path:not(.gx-edge)').getAttribute("d")).toBe(
			arrowHead("cross").d,
		);
		expect(heads("E")).toEqual(["gx-edge-head", "gx-edge-head"]);
		expect(root.querySelector('[data-flowchart-edge="A>E"] .gx-edge').getAttribute("class")).toBe(
			"gx-edge gx-dashed",
		);
	});

	test("draws a dotted line thick when it is both", () => {
		const { root } = draw({
			nodes: [node("A"), node("B")],
			edges: [edge("A", "B", { stroke: "dotted", thick: true })],
		});

		expect(root.querySelector('[data-flowchart-edge="A>B"] .gx-edge').getAttribute("class")).toBe(
			"gx-edge gx-dashed gx-thick",
		);
	});

	test("draws no line for an invisible link", () => {
		const { root } = draw({ nodes: [node("A"), node("B")], edges: [edge("A", "B", { stroke: "invisible" })] });

		expect(root.querySelectorAll("[data-flowchart-edge]")).toHaveLength(0);
	});

	test("styles bold, italic and small runs and keeps the lines", () => {
		const { root } = draw({
			nodes: [
				node("A", "rect", [
					[{ text: "обычный " }, { text: "жирный", bold: true }],
					[
						{ text: "курсив", italic: true },
						{ text: "мелко", small: true },
					],
				]),
			],
		});
		const runs = [...shapeOf(root, "A").querySelectorAll("text > tspan > tspan")];

		expect(shapeOf(root, "A").querySelectorAll("text > tspan")).toHaveLength(2);
		expect(runs.map((run) => run.getAttribute("font-weight"))).toEqual([null, "600", null, null]);
		expect(runs.map((run) => run.getAttribute("font-style"))).toEqual([null, null, "italic", null]);
		expect(runs.map((run) => run.getAttribute("font-size"))).toEqual([null, null, null, "0.85em"]);
	});

	test("draws a subgraph as a frame with its title under the nodes", () => {
		const { root } = draw({
			nodes: [{ ...node("A"), parent: "S" }],
			clusters: [{ id: "S", label: [[{ text: "Группа" }]] }],
		});
		const frame = root.querySelector('[data-flowchart-cluster="S"]');

		expect(frame.querySelector("rect").getAttribute("class")).toBe("gx-group");
		expect(frame.querySelector("text").textContent).toBe("Группа");
		expect(frame.compareDocumentPosition(shapeOf(root, "A")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	test("writes a subgraph title of two lines on one line with its styles", () => {
		const { root } = draw({
			nodes: [{ ...node("A"), parent: "S" }],
			clusters: [{ id: "S", label: [[{ text: "Жирный", bold: true }], [{ text: "вторая" }]] }],
		});
		const title = root.querySelector('[data-flowchart-cluster="S"] text');

		expect(title.textContent).toBe("Жирный вторая");
		expect(title.querySelectorAll(":scope > tspan")).toHaveLength(1);
		expect(title.querySelector('tspan[font-weight="600"]').textContent).toBe("Жирный");
	});

	test("paints a node and a line in the tone of the author's colour", () => {
		const { root, svg } = draw({
			nodes: [
				{ ...node("A"), paint: { tone: "green", dashed: true } },
				{ ...node("B"), paint: { tone: "red", thick: true } },
			],
			edges: [{ ...edge("A", "B"), tone: "purple" }],
		});

		expect(shapeOf(root, "A").querySelector("rect").getAttribute("class")).toBe("gx-card gx-tone-green gx-dashed");
		expect(shapeOf(root, "B").querySelector("rect").getAttribute("class")).toBe("gx-card gx-tone-red gx-thick");
		expect(
			[...root.querySelectorAll('[data-flowchart-edge="A>B"] path')].map((path) => path.getAttribute("class")),
		).toEqual(["gx-edge gx-edge-tone-purple", "gx-edge-head gx-edge-tone-purple"]);
		expect(svg).toContain("var(--color-highlight-green, hsl(120 71% 85%))");
	});

	test("tones a subgraph frame by the author's colour", () => {
		const { root } = draw({
			nodes: [{ ...node("A"), parent: "S" }],
			clusters: [{ id: "S", label: [[{ text: "Группа" }]], paint: { tone: "green", dashed: true } }],
		});

		expect(root.querySelector('[data-flowchart-cluster="S"] rect').getAttribute("class")).toBe(
			"gx-group gx-tone-green gx-dashed",
		);
	});

	test("writes the title above the chart, at its left edge as every diagram does", () => {
		const { root } = draw({ title: "Заголовок", nodes: [node("A")] });
		const title = root.querySelector(".gx-title");

		expect(title.textContent).toBe("Заголовок");
		expect(root.getAttribute("aria-label")).toBe("Заголовок");
		expect(title.getAttribute("text-anchor")).toBeNull();
		expect(Number(title.getAttribute("x"))).toBe(MARGIN);
	});
});
