import { ExpectedDiagramError } from "../../logic/diagramErrors";
import classifyMermaidError from "./mermaidRenderError";

describe("Mermaid diagnostics without a parser hash", () => {
	// These are the installed parser's diagnostics for a missing architecture parent and a negative pie slice.
	test.each([
		"The service [a]'s parent does not exist. Please make sure the parent is created before this service",
		'"a" has invalid value: -1. Negative values are not allowed in pie charts. All slice values must be >= 0.',
		"No such shape: missing.",
		'Trying to create an existing branch. (Help: Either use a new name if you want create a new branch or try using "checkout feature")',
	])("recognizes a semantic input failure: %s", (message) => {
		const error = new Error(message);
		const classified = classifyMermaidError(error);
		expect(classified).toBeInstanceOf(ExpectedDiagramError);
		expect((classified as Error).cause).toBe(error);
	});

	test("an unfamiliar parser or renderer failure remains an unknown error", () => {
		const error = new TypeError("renderer state is missing");
		expect(classifyMermaidError(error)).toBe(error);
	});
});
