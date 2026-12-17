import withMermaid from "../withMermaid";

// app/test/__mocks__/mermaid.js stands in for mermaid everywhere else; the model needs the real parser.
jest.unmock("mermaid");

// jsdom has no URL.canParse, and mermaid checks `click … href` links with it.
URL.canParse ??= (url: string) => {
	try {
		return !!new URL(url);
	} catch {
		return false;
	}
};

import LAUNCH_PLAN from "../gantt/fixtures/launchPlan";
import getGanttModel from "../gantt/getGanttModel";
import COPY_ATTACHMENTS from "./fixtures/copyAttachments";
import getFlowchartModel from "./getFlowchartModel";

const modelOf = (text: string) => withMermaid((mermaid) => getFlowchartModel(mermaid, text));

const chart = (body: string, header = "flowchart LR") => `${header}\n    ${body.split("\n").join("\n    ")}`;

describe("Flowchart model from mermaid", () => {
	test("reads the copy-attachments chart node by node", async () => {
		const model = await modelOf(COPY_ATTACHMENTS);

		expect(model.direction).toBe("LR");
		expect(model.nodes).toHaveLength(10);
		expect(model.nodes.filter((node) => node.shape === "diamond").map((node) => node.id)).toEqual(["Q", "P", "H"]);
		expect(model.edges).toHaveLength(11);
		expect(model.edges.filter((edge) => edge.label.length).map((edge) => edge.label[0][0].text)).toEqual([
			"да",
			"нет",
			"да",
			"нет",
			"да",
			"нет",
		]);
	});

	test("gives every classic shape its own name", async () => {
		const model = await modelOf(
			chart(
				[
					"a1[Шаг] --> a2(Круглый) --> a3[[Подпрограмма]] --> a4([Капсула]) --> a5{Решение} --> a6{{Шестиугольник}}",
					"a7[(База)] --> a8((Круг)) --> a9(((Двойной))) --> b1>Флажок] --> b2[/Параллелограмм/] --> b3[\\Обратный\\]",
					"b4[/Трапеция\\] --> b5[\\Перевернутая/] --> b6",
				].join("\n"),
			),
		);

		expect(Object.fromEntries(model.nodes.map((node) => [node.id, node.shape]))).toEqual({
			a1: "rect",
			a2: "round",
			a3: "subroutine",
			a4: "stadium",
			a5: "diamond",
			a6: "hexagon",
			a7: "cylinder",
			a8: "circle",
			a9: "doublecircle",
			b1: "odd",
			b2: "lean_right",
			b3: "lean_left",
			b4: "trapezoid",
			b5: "inv_trapezoid",
			b6: "rect",
		});
		expect(model.nodes.find((node) => node.id === "b6").label).toEqual([[{ text: "b6" }]]);
	});

	test("reads every kind of line", async () => {
		const model = await modelOf(
			chart(
				[
					"a --> b1",
					"a --- b2",
					"a -.-> b3",
					"a -.- b4",
					"a ==> b5",
					"a === b6",
					"a --o b7",
					"a --x b8",
					"a <--> b9",
					"a o--o c1",
					"a x--x c2",
					"a ~~~ c3",
					"a ----> c4",
				].join("\n"),
			),
		);

		expect(model.edges.map((edge) => [edge.to, edge.start, edge.end, edge.stroke, edge.minlen])).toEqual([
			["b1", "none", "arrow", "normal", 1],
			["b2", "none", "none", "normal", 1],
			["b3", "none", "arrow", "dotted", 1],
			["b4", "none", "none", "dotted", 1],
			["b5", "none", "arrow", "thick", 1],
			["b6", "none", "none", "thick", 1],
			["b7", "none", "circle", "normal", 1],
			["b8", "none", "cross", "normal", 1],
			["b9", "arrow", "arrow", "normal", 1],
			["c1", "circle", "circle", "normal", 1],
			["c2", "cross", "cross", "normal", 1],
			["c3", "none", "none", "invisible", 1],
			["c4", "none", "arrow", "normal", 3],
		]);
	});

	test("splits a label into lines and styled runs", async () => {
		const model = await modelOf(
			chart('A["Знак #35; и <b>жирный</b><br>вторая <i>строка</i> <small>мелко</small>"] --> B'),
		);

		expect(model.nodes[0].label).toEqual([
			[{ text: "Знак # и " }, { text: "жирный", bold: true }],
			[{ text: "вторая " }, { text: "строка", italic: true }, { text: " " }, { text: "мелко", small: true }],
		]);
	});

	test("keeps a style open across a line break", async () => {
		const model = await modelOf(chart('A["<b>one<br>two</b> three"] --> B'));

		expect(model.nodes[0].label).toEqual([
			[{ text: "one", bold: true }],
			[{ text: "two", bold: true }, { text: " three" }],
		]);
	});

	test("shows the characters mermaid writes back as HTML entities", async () => {
		const model = await modelOf(
			chart('A["x < 5<br>y > 3"] -->|"x > 0 & y"| B["Tom & Jerry"]\nB --> C["Плюс &amp; минус"]'),
		);

		expect(model.nodes.map((node) => node.label.map((line) => line.map((run) => run.text).join("")))).toEqual([
			["x < 5", "y > 3"],
			["Tom & Jerry"],
			["Плюс & минус"],
		]);
		expect(model.edges[0].label).toEqual([[{ text: "x > 0 & y" }]]);
	});

	test("reads subgraphs, their nesting and direction", async () => {
		const model = await modelOf(
			chart(
				'U --> R\nsubgraph ges ["GES"]\n    direction TB\n    R["Чтение"] --> S\n    subgraph inner [Внутри]\n        D[Глубоко]\n    end\nend',
			),
		);

		expect(model.clusters).toEqual([
			{ id: "ges", label: [[{ text: "GES" }]], direction: "TB", paint: { tone: "blue" } },
			{ id: "inner", label: [[{ text: "Внутри" }]], parent: "ges" },
		]);
		expect(Object.fromEntries(model.nodes.map((node) => [node.id, node.parent]))).toEqual({
			U: undefined,
			R: "ges",
			S: "ges",
			D: "inner",
		});
	});

	test("reads the author's colours as tones of the theme", async () => {
		const model = await modelOf(
			chart(
				[
					"A[Готово] --> B[Ручное] --> C[Назад] --> D[Серый] --> E[Пунктир]",
					"classDef auto fill:#dcfce7,stroke:#16a34a,color:#14532d",
					"classDef manual fill:#fef3c7,stroke:#d97706,color:#78350f,stroke-width:2px",
					"classDef grey fill:#e8ecef,stroke:#333",
					"class A auto",
					"class B manual",
					"D:::grey",
					"style C fill:#fee2e2,stroke:#dc2626",
					"style E fill:#ffffff,stroke:#94a3b8,stroke-dasharray:4 3",
					"linkStyle 1 stroke:#6366f1",
					"linkStyle 2 stroke:#9f3a34,stroke-dasharray:3 3",
					"linkStyle 3 stroke:transparent,stroke-width:0px",
				].join("\n"),
			),
		);

		expect(Object.fromEntries(model.nodes.map((node) => [node.id, node.paint]))).toEqual({
			A: { tone: "green" },
			B: { tone: "yellow", thick: true },
			C: { tone: "red" },
			D: undefined,
			E: { dashed: true },
		});
		expect(model.edges.map((edge) => [edge.stroke, edge.tone])).toEqual([
			["normal", undefined],
			["normal", "purple"],
			["dotted", "red"],
			["invisible", undefined],
		]);
	});

	test("keeps dots and width of a line apart when linkStyle sets one of them", async () => {
		const model = await modelOf(
			chart(
				[
					"a --> b1",
					"a -.-> b2",
					"a ==> b3",
					"a ==> b4",
					"a -.-> b5",
					"linkStyle 0 stroke-width:3px,stroke-dasharray:4 3",
					"linkStyle 1 stroke-width:3px",
					"linkStyle 2 stroke-dasharray:4 3",
					"linkStyle 3 stroke-width:1px",
					"linkStyle 4 stroke-dasharray:0",
				].join("\n"),
			),
		);

		expect(model.edges.map((edge) => [edge.to, edge.stroke, edge.thick])).toEqual([
			["b1", "dotted", true],
			["b2", "dotted", true],
			["b3", "dotted", true],
			["b4", "normal", undefined],
			["b5", "normal", undefined],
		]);
	});

	test("paints every node with classDef default", async () => {
		const model = await modelOf(chart("A --> B\nclassDef default fill:#dbeafe,stroke:#1d4ed8"));

		expect(model.nodes.map((node) => node.paint)).toEqual([{ tone: "blue" }, { tone: "blue" }]);
	});

	test("paints every node with classDef node, under its own class", async () => {
		const model = await modelOf(
			chart("A --> B\nclassDef node fill:#dcfce7\nclassDef bug fill:#fee2e2\nclass B bug"),
		);

		expect(model.nodes.map((node) => node.paint)).toEqual([{ tone: "green" }, { tone: "red" }]);
	});

	test("paints a subgraph by its own style and classes", async () => {
		const model = await modelOf(
			chart(
				"subgraph S [Группа]\n    A --> B\nend\nsubgraph T [Вторая]\n    C\nend\nstyle S fill:#dcfce7,stroke:#16a34a\nclassDef warm fill:#fef3c7,stroke:#d97706,stroke-dasharray:4 3\nclass T warm",
			),
		);

		expect(Object.fromEntries(model.clusters.map((cluster) => [cluster.id, cluster.paint]))).toEqual({
			S: { tone: "green" },
			T: { tone: "yellow", dashed: true },
		});
	});

	test("tones the subgraphs at the top the author left without a colour, one tone after another", async () => {
		const model = await modelOf(
			chart(
				[
					"subgraph A [Первая]\n    a\n    subgraph AA [Внутри]\n        aa\n    end\nend",
					"subgraph B [Своя]\n    b\nend",
					"subgraph C [Вторая]\n    c\nend",
					"subgraph D [Серая]\n    d\nend",
					"subgraph E [Пунктир]\n    e\nend",
					"style B fill:#fee2e2,stroke:#dc2626",
					"style D fill:#e8ecef,stroke:#333",
					"style E stroke-dasharray:4 3",
				].join("\n"),
			),
		);

		expect(Object.fromEntries(model.clusters.map((cluster) => [cluster.id, cluster.paint]))).toEqual({
			A: { tone: "blue" },
			AA: undefined,
			B: { tone: "red" },
			C: { tone: "green" },
			D: undefined,
			E: { tone: "orange", dashed: true },
		});
	});

	test("reads graph as a flowchart and its direction", async () => {
		expect((await modelOf("graph TD\n    A --> B")).direction).toBe("TB");
		expect((await modelOf("graph\n    A --> B")).direction).toBe("TB");
		expect((await modelOf("flowchart RL\n    A --> B")).direction).toBe("RL");
		expect((await modelOf("flowchart BT\n    A --> B")).direction).toBe("BT");
	});

	test("takes the title from the frontmatter", async () => {
		expect((await modelOf("---\ntitle: Заголовок\n---\nflowchart LR\n    A --> B")).title).toBe("Заголовок");
	});

	test.each([
		["an empty subgraph", chart("subgraph S [Пустой]\nend\nA --> B")],
		["a subgraph titled in markdown", chart('subgraph S ["`**Группа**`"]\n    A\nend\nA --> B')],
		["a line curve", chart("A --> B\nlinkStyle 0 interpolate basis")],
		["a default line curve", chart("A --> B\nlinkStyle default interpolate linear")],
		["a class on a line", chart("A e1@--> B\nclass e1 animate")],
		["a link in a label", chart("A[\"<a href='https://gram.ax'>Gramax</a>\"] --> B")],
		["a coloured run", chart("A[\"<span style='color:red'>красный</span>\"] --> B")],
		["a subscript", chart('A["H<sub>2</sub>O"] --> B')],
		["a click link", chart('A --> B\nclick A "https://gram.ax"')],
		["a click call", chart("A --> B\nclick A call doSomething()")],
		["a new shape", chart('A@{ shape: doc, label: "Документ" } --> B')],
		["a new shape that looks classic", chart("A@{ shape: diamond } --> B")],
		["an icon", chart("A[fa:fa-car Машина] --> B")],
		["a markdown node", chart('A["`**жирный**`"] --> B')],
		["a markdown line label", chart('A -- "`**жирный**`" --> B')],
		["an init directive", `%%{init: {"flowchart": {"curve": "linear"}}}%%\n${chart("A --> B")}`],
		["frontmatter settings", `---\nconfig:\n  look: handDrawn\n---\n${chart("A --> B")}`],
		["the elk layout", `---\nconfig:\n  layout: elk\n---\n${chart("A --> B")}`],
		["flowchart-elk", "flowchart-elk LR\n    A --> B"],
		["no nodes", "flowchart LR"],
		["a sequence diagram", "sequenceDiagram\n    A->>B: Привет"],
		["a gantt chart", LAUNCH_PLAN],
	])("leaves %s to mermaid", async (_, text) => {
		expect(await modelOf(text)).toBeNull();
	});

	test("keeps a line to a whole subgraph as the author wrote it", async () => {
		const model = await modelOf(chart("subgraph S [Группа]\n    A\nend\nB --> S\nS -- далее --> C"));

		expect(model.edges.map(({ from, to }) => [from, to])).toEqual([
			["B", "S"],
			["S", "C"],
		]);
	});

	test.each([
		["from a subgraph to what it holds", chart("subgraph S [Группа]\n    A\nend\nS --> A"), ["S", "A"]],
		["from what a subgraph holds to it", chart("subgraph S [Группа]\n    A\nend\nA --> S"), ["A", "S"]],
		[
			"from a subgraph to one inside it",
			chart("subgraph O [Снаружи]\n    subgraph I [Внутри]\n        A\n    end\nend\nO --> I"),
			["O", "I"],
		],
		["from a subgraph to itself", chart("subgraph S [Группа]\n    A\nend\nS --> S"), ["S", "S"]],
	])("keeps a line %s as the author wrote it", async (_, text, ends) => {
		const model = await modelOf(text);

		expect(model.edges.map(({ from, to }) => [from, to])).toEqual([ends]);
	});

	test("draws a plain quoted label next to a markdown-looking one in the code", async () => {
		expect(await modelOf(chart('A["Hello"] --> B\n%% A["`Hello`"]'))).not.toBeNull();
	});

	test("draws an empty settings block in the frontmatter itself", async () => {
		expect(await modelOf(`---\nconfig: {}\n---\n${chart("A --> B")}`)).not.toBeNull();
	});

	test("rejects broken code", async () => {
		await expect(modelOf("flowchart LR\n    A -->")).rejects.toThrow();
	});

	test("keeps every model to its own diagram when they are read together", async () => {
		const other = chart("X1 --> X2 --> X3");
		for (let run = 0; run < 50; run++) {
			const pause = () => new Promise((resolve) => setTimeout(resolve, Math.random() * 3));
			const [first, gantt, second] = await Promise.all([
				pause().then(() => modelOf(COPY_ATTACHMENTS)),
				pause().then(() => withMermaid((mermaid) => getGanttModel(mermaid, LAUNCH_PLAN))),
				pause().then(() => modelOf(other)),
			]);
			expect(first.nodes.map((node) => node.id)).toEqual(["C", "V", "Q", "T", "P", "F", "H", "M", "X", "N"]);
			expect(gantt.tasks).toHaveLength(6);
			expect(second.nodes.map((node) => node.id)).toEqual(["X1", "X2", "X3"]);
		}
	});
});
