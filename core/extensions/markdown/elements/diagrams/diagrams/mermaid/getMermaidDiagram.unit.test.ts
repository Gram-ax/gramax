import t from "@ext/localization/locale/translate";
import DiagramError from "@ext/markdown/elements/diagrams/component/DiagramError";
import * as diagramErrors from "@ext/markdown/elements/diagrams/logic/diagramErrors";
import { feature } from "@ext/toggleFeatures/features";
import mermaid from "mermaid";
import { DIAGRAM_CLASS, KIT_STYLE, kitOverrides } from "../kit/style";
import COPY_ATTACHMENTS from "./flowchart/fixtures/copyAttachments";
import LAUNCH_PLAN from "./gantt/fixtures/launchPlan";
import getMermaidDiagram from "./getMermaidDiagram";
import NATIVE_DIAGRAMS from "./native/nativeDiagrams";
import SAVE_FLOW from "./sequence/fixtures/saveFlow";

jest.unmock("mermaid");
jest.mock("@components/AlertError", () => () => null);
jest.mock("@ext/toggleFeatures/features", () => ({ feature: jest.fn() }));

const nativeDiagrams = (enabled: boolean) => jest.mocked(feature).mockImplementation(() => enabled);

describe("Mermaid diagram", () => {
	beforeEach(() => nativeDiagrams(true));
	afterEach(() => jest.restoreAllMocks());

	test("is drawn as the Gramax Gantt for gantt code", async () => {
		expect(await getMermaidDiagram(LAUNCH_PLAN)).toMatch(
			/^<svg\b[^>]*\sdata-gantt=""[^>]*\sdata-gx-diagram="gantt"/,
		);
	});

	// An engine joins this table with a fixture when it moves to the kit.
	test.each([
		["gantt", LAUNCH_PLAN],
		["flowchart", COPY_ATTACHMENTS],
		["sequence", SAVE_FLOW],
	])("%s is drawn with the kit and leaves its classes alone", async (_, code) => {
		const svg = new DOMParser().parseFromString(await getMermaidDiagram(code), "image/svg+xml").documentElement;
		const engineStyle = svg.querySelector("style").textContent.replace(KIT_STYLE, "");

		expect(svg.classList).toContain(DIAGRAM_CLASS);
		expect(svg.querySelector("style").textContent).toContain(KIT_STYLE);
		expect(kitOverrides(engineStyle)).toEqual([]);
		expect(svg.querySelector("marker")).toBeNull();
	});

	test("is drawn by mermaid when the Gramax diagrams are turned off", async () => {
		nativeDiagrams(false);
		const render = jest.spyOn(mermaid, "render").mockResolvedValue({ svg: "<svg>mermaid</svg>" } as never);

		expect(await getMermaidDiagram(LAUNCH_PLAN)).toBe("<svg>mermaid</svg>");
		expect(render).toHaveBeenCalled();
	});

	test("is drawn as the Gramax flowchart for flowchart and graph code", async () => {
		expect(await getMermaidDiagram(COPY_ATTACHMENTS)).toMatch(/^<svg\b[^>]*\sdata-gx-diagram="flowchart"/);
		expect(await getMermaidDiagram("graph TD\n    A --> B")).toMatch(/^<svg\b[^>]*\sdata-gx-diagram="flowchart"/);
	});

	test("leaves a flowchart to mermaid when the Gramax diagrams are turned off", async () => {
		nativeDiagrams(false);
		const render = jest.spyOn(mermaid, "render").mockResolvedValue({ svg: "<svg>mermaid</svg>" } as never);

		expect(await getMermaidDiagram(COPY_ATTACHMENTS)).toBe("<svg>mermaid</svg>");
		expect(render).toHaveBeenCalled();
	});

	test("reports a broken flowchart as invalid syntax", async () => {
		await expect(getMermaidDiagram("flowchart LR\n    A -->")).rejects.toThrow(t("diagram.error.invalid-syntax"));
		await expect(getMermaidDiagram("flowchart LR\n    A -->")).rejects.toBeInstanceOf(
			diagramErrors.ExpectedDiagramError,
		);
	});

	test("the alert keeps the parser's line and diagnostic in its details", async () => {
		const failure = await getMermaidDiagram("flowchart LR\n    A --> B\n    A -->").catch((error) => error);
		expect(failure).toBeInstanceOf(diagramErrors.ExpectedDiagramError);
		expect(failure.cause.cause).toMatch(/Parse error on line \d+:/);
		const alert = DiagramError({ error: failure, diagramName: "Mermaid" });
		expect(alert.props.error.stack).toMatch(/Parse error on line \d+:/);
		expect(alert.props.error.stack).toContain("Expecting");
	});

	test.each(["linkStyle 5 stroke:red", "linkStyle 5 interpolate basis"])(
		"unclassified input-triggered TypeError stays unknown: %s",
		async (style) => {
			const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
			const failure = await getMermaidDiagram(`flowchart LR\n A --> B\n ${style}`).catch((error) => error);
			expect(failure).toBeInstanceOf(diagramErrors.UnexpectedDiagramError);
			expect(failure.cause).toBeInstanceOf(TypeError);
			expect(report).toHaveBeenCalledWith(failure.cause, { type: "Mermaid", phase: "render" });
		},
	);

	test("the alert of an unexpected failure explains it and keeps the original in its details", async () => {
		jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		const failure = await getMermaidDiagram("flowchart LR\n A --> B\n linkStyle 5 stroke:red").catch((e) => e);
		const alert = DiagramError({ error: failure, diagramName: "Mermaid" });
		expect(alert.props.error.message).toBe(t("diagram.error.unexpected"));
		expect(alert.props.error.stack).toContain(failure.cause.message);
	});

	test("an unclassified failure on a gantt accepted by the parser is treated as a renderer bug", async () => {
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		await expect(
			getMermaidDiagram("gantt\n    dateFormat YYYY-MM-DD\n    A :2026-10-12, , ,"),
		).rejects.toBeInstanceOf(diagramErrors.UnexpectedDiagramError);
		expect(report).toHaveBeenCalledWith(expect.any(TypeError), expect.objectContaining({ type: "Mermaid" }));
	});

	test("does not disguise an unexpected Mermaid renderer failure as invalid syntax", async () => {
		nativeDiagrams(false);
		const error = new TypeError("renderer state is missing");
		jest.spyOn(mermaid, "render").mockRejectedValue(error);
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});

		await expect(getMermaidDiagram("flowchart LR\n    A --> B")).rejects.toMatchObject({
			message: t("diagram.error.unexpected"),
			cause: error,
		});
		expect(report).toHaveBeenCalledWith(error, expect.objectContaining({ type: "Mermaid" }));
	});

	test("reports a broken native renderer even when Mermaid draws the fallback", async () => {
		const engine = NATIVE_DIAGRAMS.find((item) => item.type === "gantt");
		const error = new TypeError("native renderer state is missing");
		jest.spyOn(engine, "render").mockImplementation(() => {
			throw error;
		});
		jest.spyOn(mermaid, "render").mockResolvedValue({ svg: "<svg>fallback</svg>" } as never);
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});

		expect(await getMermaidDiagram(LAUNCH_PLAN)).toBe("<svg>fallback</svg>");
		expect(report).toHaveBeenCalledWith(error, expect.objectContaining({ phase: "native-gantt-render" }));
	});
});
