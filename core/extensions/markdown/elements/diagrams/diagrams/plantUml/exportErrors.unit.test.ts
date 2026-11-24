import * as pdfCode from "@ext/markdown/elements/codeBlockLowlight/pdf/code";
import * as wordCode from "@ext/markdown/elements/codeBlockLowlight/word";
import * as diagramErrors from "../../logic/diagramErrors";
import { pdfDiagramRenderer } from "../../pdf/pdfDiagramRenderer";
import { WordDiagramRenderer } from "../../word/WordDiagramRenderer";
import { plantUmlHandler } from "./pdf/plantUml";
import { plantUMLWordLayout } from "./word/plantUml";

jest.mock("@ext/wordExport/getWordResourceManager", () =>
	jest.fn(async (_options, context) => context.resourceManager),
);
jest.mock("@ext/wordExport/error", () => ({ errorWordLayout: async () => ["unavailable-diagram"] }));

const node = { type: "Plant-uml", attrs: { src: "./diagram.puml" } };
const source = "@startsalt\n{ [OK] }\n@endsalt";
const parserContext = { getLanguage: () => "ru", getDiagramRendererServerUrl: () => "https://diagrams.example" };
const context = { parserContext, resourceManager: {} } as never;
const wordProps = { tag: { attributes: node.attrs }, addOptions: {}, wordRenderContext: context } as never;

describe("Salt source export failures", () => {
	afterEach(() => jest.restoreAllMocks());

	test("a Word code block failure reports the original exception and returns a local fallback", async () => {
		const error = new TypeError("Word code block broke");
		jest.spyOn(WordDiagramRenderer, "getDiagramContent").mockResolvedValue(source);
		jest.spyOn(wordCode, "getCodeBlock").mockRejectedValue(error);
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		await expect(plantUMLWordLayout(wordProps)).resolves.toEqual(["unavailable-diagram"]);
		expect(report).toHaveBeenCalledWith(error, { type: "Salt", phase: "word-export" });
	});

	test("a PDF code block failure is reported before the document fallback handles it", async () => {
		const error = new TypeError("PDF code block broke");
		jest.spyOn(pdfDiagramRenderer, "getDiagramContent").mockResolvedValue(source);
		jest.spyOn(pdfCode, "codeBlockHandler").mockImplementation(() => {
			throw error;
		});
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		await expect(plantUmlHandler(node, context)).rejects.toBe(error);
		expect(report).toHaveBeenCalledWith(error, { type: "Salt", phase: "pdf-export" });
	});

	test("an unknown Word source probe failure is reported even when diagram fallback succeeds", async () => {
		const error = new TypeError("Word resource probe broke");
		jest.spyOn(WordDiagramRenderer, "getDiagramContent").mockRejectedValue(error);
		jest.spyOn(WordDiagramRenderer, "renderSimpleDiagram").mockResolvedValue([]);
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		await expect(plantUMLWordLayout(wordProps)).resolves.toEqual([]);
		expect(report).toHaveBeenCalledWith(error, { type: "Plant-uml", phase: "word-export" });
	});

	test("an unknown PDF source probe failure is reported even when diagram fallback succeeds", async () => {
		const error = new TypeError("PDF resource probe broke");
		jest.spyOn(pdfDiagramRenderer, "getDiagramContent").mockRejectedValue(error);
		jest.spyOn(pdfDiagramRenderer, "renderSimpleDiagram").mockResolvedValue({
			base64: "image",
			size: { width: 10, height: 10 },
		});
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		await expect(plantUmlHandler(node, context)).resolves.toHaveProperty("stack");
		expect(report).toHaveBeenCalledWith(error, { type: "Plant-uml", phase: "pdf-export" });
	});
});
