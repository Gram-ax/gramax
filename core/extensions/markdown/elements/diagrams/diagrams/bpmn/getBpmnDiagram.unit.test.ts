import Diagrams from "@core/components/Diagram/Diagrams";
import DiagramType from "@core/components/Diagram/DiagramType";
import t from "@ext/localization/locale/translate";
import getBoundsFromModel from "@ext/markdown/elements/diagrams/diagrams/bpmn/getBoundsFromModel";
import getBpmnDiagram, * as bpmnRenderer from "@ext/markdown/elements/diagrams/diagrams/bpmn/getBpmnDiagram";
import * as mermaidRenderer from "@ext/markdown/elements/diagrams/diagrams/mermaid/getMermaidDiagram";
import * as plantUmlRenderer from "@ext/markdown/elements/diagrams/diagrams/plantUml/getPlantUmlDiagram";
import * as diagramErrors from "@ext/markdown/elements/diagrams/logic/diagramErrors";
import Viewer from "bpmn-js/lib/Viewer";

type Element = {
	parent?: unknown;
	x?: number;
	y?: number;
	width?: number;
	height?: number;
	waypoints?: { x: number; y: number }[];
};

const registry = (elements: Element[]) => ({ getAll: () => elements });
const root = { parent: undefined, x: 0, y: 0 };
const task = (x: number, y: number) => ({ parent: {}, x, y, width: 100, height: 80 });

describe("Canvas size covers the whole drawing", () => {
	test("two tasks in a row give a canvas around them", () => {
		expect(getBoundsFromModel(registry([root, task(100, 100), task(400, 100)]))).toEqual({
			x: 80,
			y: 80,
			width: 440,
			height: 120,
		});
	});

	test("a connection looping above the shapes is inside the canvas", () => {
		const loop = {
			parent: {},
			waypoints: [
				{ x: 450, y: 100 },
				{ x: 450, y: -120 },
				{ x: 150, y: -120 },
			],
		};

		const bounds = getBoundsFromModel(registry([root, task(100, 100), task(400, 100), loop]));

		expect(bounds.y).toBe(-140);
		expect(bounds.y + bounds.height).toBeGreaterThanOrEqual(180);
	});

	test("the root element is not counted — it is not part of the drawing", () => {
		expect(getBoundsFromModel(registry([root]))).toBeNull();
	});
});

describe("A file that cannot be drawn says so", () => {
	afterEach(() => jest.restoreAllMocks());

	test("malformed XML is an expected input failure", async () => {
		await expect(getBpmnDiagram("<not-xml")).rejects.toBeInstanceOf(diagramErrors.ExpectedDiagramError);
	});

	test("an SVG export bug is reported with its original exception", async () => {
		const error = new TypeError("SVG export state is missing");
		jest.spyOn(Viewer.prototype, "saveSVG").mockRejectedValue(error);
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});

		await expect(getBpmnDiagram(TWO_TASKS)).rejects.toMatchObject({
			message: t("diagram.error.unexpected"),
			cause: error,
		});
		expect(report).toHaveBeenCalledWith(error, expect.objectContaining({ type: "Bpmn" }));
	});
	test("empty content is rejected before the library is loaded", async () => {
		await expect(getBpmnDiagram("")).rejects.toThrow();
	});
});

describe("Every diagram type reaches a renderer", () => {
	// Salt is HTML that Gramax draws itself (`SaltDiagram`), not a picture `Diagrams` fetches.
	type Picture = Exclude<DiagramType, DiagramType.salt>;
	const RENDERERS: Record<Picture, { default: (content: string, ...rest: never[]) => Promise<string> }> = {
		[DiagramType.mermaid]: mermaidRenderer,
		[DiagramType["plant-uml"]]: plantUmlRenderer,
		[DiagramType.bpmn]: bpmnRenderer,
	};

	afterEach(() => {
		jest.restoreAllMocks();
	});

	const pictures = Object.values(DiagramType).filter((type): type is Picture => type !== DiagramType.salt);

	test.each(pictures)("%s is drawn by its own renderer", async (type) => {
		const render = jest.spyOn(RENDERERS[type], "default").mockResolvedValue(`${type} picture`);

		await expect(new Diagrams("").getDiagram(type, "x")).resolves.toBe(`${type} picture`);
		expect(render.mock.calls[0][0]).toBe("x");
	});

	test("a type nobody registered is reported, not silently drawn as an empty block", async () => {
		const rendered = new Diagrams("").getDiagram("Custom" as DiagramType, "x");

		await expect(rendered).rejects.toThrow(t("diagram.error.wrong-name"));
		await expect(rendered).rejects.toMatchObject({ cause: { message: "unknown diagram type: Custom" } });
	});
});

const diagram = (shapes: string, edges = "", process = "") => `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="D" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="P" isExecutable="false">${process}</bpmn:process>
  <bpmndi:BPMNDiagram id="Di"><bpmndi:BPMNPlane id="Pl" bpmnElement="P">${shapes}${edges}</bpmndi:BPMNPlane></bpmndi:BPMNDiagram>
</bpmn:definitions>`;

const TWO_TASKS = diagram(
	'<bpmndi:BPMNShape id="A_di" bpmnElement="A"><dc:Bounds x="100" y="100" width="100" height="80"/></bpmndi:BPMNShape>' +
		'<bpmndi:BPMNShape id="B_di" bpmnElement="B"><dc:Bounds x="400" y="100" width="100" height="80"/></bpmndi:BPMNShape>',
	'<bpmndi:BPMNEdge id="F1_di" bpmnElement="F1"><di:waypoint x="200" y="140"/><di:waypoint x="400" y="140"/></bpmndi:BPMNEdge>',
	'<bpmn:task id="A" name="Согласование"><bpmn:outgoing>F1</bpmn:outgoing></bpmn:task>' +
		'<bpmn:task id="B" name="Публикация"><bpmn:incoming>F1</bpmn:incoming></bpmn:task>' +
		'<bpmn:sequenceFlow id="F1" sourceRef="A" targetRef="B"/>',
);

const LOOP_ABOVE_SHAPES = diagram(
	'<bpmndi:BPMNShape id="A_di" bpmnElement="A"><dc:Bounds x="100" y="100" width="100" height="80"/></bpmndi:BPMNShape>' +
		'<bpmndi:BPMNShape id="B_di" bpmnElement="B"><dc:Bounds x="400" y="100" width="100" height="80"/></bpmndi:BPMNShape>',
	'<bpmndi:BPMNEdge id="F1_di" bpmnElement="F1"><di:waypoint x="200" y="140"/><di:waypoint x="400" y="140"/></bpmndi:BPMNEdge>' +
		'<bpmndi:BPMNEdge id="F2_di" bpmnElement="F2"><di:waypoint x="450" y="100"/><di:waypoint x="450" y="-120"/><di:waypoint x="150" y="-120"/><di:waypoint x="150" y="100"/></bpmndi:BPMNEdge>',
	'<bpmn:task id="A" name="A"><bpmn:outgoing>F1</bpmn:outgoing><bpmn:incoming>F2</bpmn:incoming></bpmn:task>' +
		'<bpmn:task id="B" name="B"><bpmn:incoming>F1</bpmn:incoming><bpmn:outgoing>F2</bpmn:outgoing></bpmn:task>' +
		'<bpmn:sequenceFlow id="F1" sourceRef="A" targetRef="B"/>' +
		'<bpmn:sequenceFlow id="F2" sourceRef="B" targetRef="A"/>',
);

const viewBox = (svg: string) =>
	svg
		.match(/viewBox="([^"]+)"/)?.[1]
		.split(" ")
		.map(Number);

describe("A diagram is drawn without a browser", () => {
	test("shapes land where the diagram layout puts them", async () => {
		const svg = await getBpmnDiagram(TWO_TASKS);

		expect(svg).toContain("matrix(1 0 0 1 100 100)");
		expect(svg).toContain("matrix(1 0 0 1 400 100)");
	});

	test("task names reach the picture", async () => {
		const svg = await getBpmnDiagram(TWO_TASKS);

		expect(svg).toContain("Согласование");
		expect(svg).toContain("Публикация");
	});

	test("the picture is self-contained — no request leaves it", async () => {
		const svg = await getBpmnDiagram(TWO_TASKS);
		const external = [...svg.matchAll(/https?:\/\/[^"\s>]+/g)].map((m) => m[0]);

		expect(external.every((url) => url.includes("w3.org") || url.includes("bpmn.io"))).toBe(true);
	});

	test("colours come from the palette, not from variables that die in export", async () => {
		const svg = await getBpmnDiagram(TWO_TASKS, { stroke: "#ff0000", fill: "#00ff00", label: "#0000ff" });

		expect(svg).toContain("#ff0000");
		expect(svg).not.toContain("var(--");
	});

	test("the canvas is declared once — the size is replaced, not appended", async () => {
		const svg = await getBpmnDiagram(TWO_TASKS);
		const openingTag = svg.match(/<svg[^>]*>/)[0];

		expect(openingTag.match(/viewBox=/g)).toHaveLength(1);
		expect(openingTag.match(/width=/g)).toHaveLength(1);
	});
});

describe("Canvas size covers the whole drawing, end to end", () => {
	test("a connection looping above the shapes stays inside the canvas", async () => {
		const svg = await getBpmnDiagram(LOOP_ABOVE_SHAPES);
		const [, y] = viewBox(svg);

		expect(y).toBeLessThanOrEqual(-120);
	});

	test("a diagram without a loop is not padded to the loop's size", async () => {
		const svg = await getBpmnDiagram(TWO_TASKS);
		const [, y] = viewBox(svg);

		expect(y).toBe(80);
	});
});

describe("A file that cannot be drawn says so", () => {
	test("a bpmn file without a diagram layout is rejected", async () => {
		const noLayout = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="D" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="P" isExecutable="false"><bpmn:task id="A" name="A"/></bpmn:process>
</bpmn:definitions>`;

		await expect(getBpmnDiagram(noLayout)).rejects.toBeInstanceOf(diagramErrors.ExpectedDiagramError);
	});
});
