import { bpmnWordLayout } from "@ext/markdown/elements/diagrams/diagrams/bpmn/word/bpmn";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(),
}));

jest.mock("@ext/wordExport/getWordResourceManager", () => jest.fn(async (_options, _context, manager) => manager));

jest.mock("@ext/markdown/elements/diagrams/word/WordDiagramRenderer", () => ({
	WordDiagramRenderer: {
		renderSimpleDiagram: jest.fn(async () => ["rendered-bpmn"]),
	},
}));

jest.mock("@ext/wordExport/error", () => ({
	errorWordLayout: jest.fn(async () => ["unsupported-bpmn"]),
}));

const getExecutingEnvironment = jest.requireMock("@app/resolveModule/env").getExecutingEnvironment as jest.Mock;

const props = {
	tag: { type: "diagrams", attrs: { diagramName: "Bpmn", src: "./process.bpmn" } },
	addOptions: {},
	wordRenderContext: {
		parserContext: { getLanguage: () => "ru" },
		resourceManager: { getContent: jest.fn() },
	},
} as never;

describe("BPMN DOCX export", () => {
	test.each(["web", "tauri"])("renders the diagram in the %s editor", async (environment) => {
		getExecutingEnvironment.mockReturnValue(environment);

		await expect(bpmnWordLayout(props)).resolves.toEqual(["rendered-bpmn"]);
	});

	test.each(["docportal", "cli"])("uses the unsupported element in %s", async (environment) => {
		getExecutingEnvironment.mockReturnValue(environment);

		await expect(bpmnWordLayout(props)).resolves.toEqual(["unsupported-bpmn"]);
	});
});
