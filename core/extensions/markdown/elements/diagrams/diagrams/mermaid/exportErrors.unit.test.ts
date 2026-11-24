import { ResourceNotFoundError } from "@core-ui/ContextServices/ResourceService/errors";
import * as diagramErrors from "../../logic/diagramErrors";
import { mermaidHandler } from "./pdf/mermaid";
import { mermaidWordLayout } from "./word/mermaid";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "docportal",
}));
jest.mock("@ext/wordExport/getWordResourceManager", () =>
	jest.fn(async (_options, context) => context.resourceManager),
);
jest.mock("@ext/wordExport/error", () => ({ errorWordLayout: async () => ["unavailable-diagram"] }));

const node = { type: "Mermaid", attrs: { diagramName: "Mermaid", src: "./diagram.mermaid" } };
const wordProps = (getContent: () => Promise<Buffer>) =>
	({
		tag: { attributes: node.attrs },
		addOptions: {},
		wordRenderContext: { parserContext: { getLanguage: () => "ru" }, resourceManager: { getContent } },
	}) as never;

describe("Server Mermaid source export", () => {
	afterEach(() => jest.restoreAllMocks());

	test("a missing Word resource becomes a local unavailable diagram", async () => {
		await expect(mermaidWordLayout(wordProps(async () => undefined))).resolves.toEqual(["unavailable-diagram"]);
	});

	test("an unknown Word resource failure reaches diagnostics with its original exception", async () => {
		const error = new TypeError("resource manager broke");
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		await expect(
			mermaidWordLayout(
				wordProps(async () => {
					throw error;
				}),
			),
		).resolves.toEqual(["unavailable-diagram"]);
		expect(report).toHaveBeenCalledWith(error, { type: "Mermaid", phase: "word-export" });
	});

	test("an unknown PDF resource failure is reported before the document fallback handles it", async () => {
		const error = new TypeError("resource manager broke");
		const report = jest.spyOn(diagramErrors, "reportDiagramError").mockImplementation(() => {});
		const context = {
			resourceManager: {
				getContent: async () => {
					throw error;
				},
			},
		} as never;
		await expect(mermaidHandler(node, context)).rejects.toBe(error);
		expect(report).toHaveBeenCalledWith(error, { type: "Mermaid", phase: "pdf-export" });
	});

	test("a missing PDF resource remains a recognized file error", async () => {
		const context = { resourceManager: { getContent: async () => undefined } } as never;
		await expect(mermaidHandler(node, context)).rejects.toBeInstanceOf(ResourceNotFoundError);
	});
});
