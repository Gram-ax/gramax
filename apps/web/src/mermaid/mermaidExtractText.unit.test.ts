import { extractTextsSvg } from "@ext/serach/modulith/parsing/extractTextsSvg";
import mermaid from "mermaid";
import { mermaidExtractText } from "./mermaidExtractText";

jest.mock("mermaid", () => ({
	initialize: jest.fn(),
	render: jest.fn(),
}));

jest.mock("@ext/serach/modulith/parsing/extractTextsSvg", () => ({ extractTextsSvg: jest.fn() }));

describe("mermaidExtractText", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		document.body.innerHTML = "<main>Existing content</main>";
	});

	afterEach(() => document.body.replaceChildren());

	test("extracts labels and removes temporary render elements", async () => {
		const svg = "<svg><text>Alice</text></svg>";
		jest.mocked(mermaid.render).mockImplementationOnce(async (_id, _definition, container) => {
			const target = container ?? document.body;
			expect(target.isConnected).toBe(true);
			target.appendChild(document.createElement("div")).innerHTML = svg;
			return { svg, diagramType: "sequence" };
		});
		jest.mocked(extractTextsSvg).mockResolvedValueOnce(["Alice"]);

		await expect(mermaidExtractText("sequenceDiagram\nAlice->>Bob: Hello")).resolves.toEqual(["Alice"]);

		expect(extractTextsSvg).toHaveBeenCalledWith(svg);
		expect(document.body.innerHTML).toBe("<main>Existing content</main>");
	});

	test("removes error rendering and propagates the original failure", async () => {
		const error = new Error("Invalid Mermaid syntax");
		jest.mocked(mermaid.render).mockImplementationOnce(async (_id, _definition, container) => {
			(container ?? document.body).appendChild(document.createElement("div")).textContent =
				"Syntax error in text";
			throw error;
		});

		await expect(mermaidExtractText("sequenceDiagram\nAlice->>Bob: Hello; broken")).rejects.toBe(error);

		expect(extractTextsSvg).not.toHaveBeenCalled();
		expect(document.body.innerHTML).toBe("<main>Existing content</main>");
	});
});
