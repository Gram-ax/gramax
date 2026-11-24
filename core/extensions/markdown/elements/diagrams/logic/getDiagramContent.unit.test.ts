import { ResourceEmptyError, ResourceNotFoundError } from "@core-ui/ContextServices/ResourceService/errors";
import getDiagramContent from "./getDiagramContent";

describe("Diagram source for export", () => {
	test("a missing resource is reported as a missing file instead of an undefined.toString crash", async () => {
		const resources = { getContent: async () => undefined };
		await expect(getDiagramContent({ src: "./missing.mermaid" }, resources)).rejects.toBeInstanceOf(
			ResourceNotFoundError,
		);
	});

	test("an empty resource is an expected input error", async () => {
		const resources = { getContent: async () => Buffer.alloc(0) };
		await expect(getDiagramContent({ src: "./empty.bpmn" }, resources)).rejects.toBeInstanceOf(ResourceEmptyError);
	});

	test("inline source does not try to load a file", async () => {
		const resources = {
			getContent: async () => {
				throw new Error("unexpected file read");
			},
		};
		expect(await getDiagramContent({ content: "graph TD\nA --> B" }, resources)).toBe("graph TD\nA --> B");
	});

	test("an unknown resource manager failure keeps its exception", async () => {
		const error = new TypeError("resource manager broke");
		const resources = {
			getContent: async () => {
				throw error;
			},
		};
		await expect(getDiagramContent({ src: "./diagram.mermaid" }, resources)).rejects.toBe(error);
	});
});
