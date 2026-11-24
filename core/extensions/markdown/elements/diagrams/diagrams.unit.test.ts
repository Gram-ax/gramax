import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import Parser from "@ext/markdown/core/Parser/Parser";
import type { JSONContent } from "@tiptap/core";

const read = async (markdown: string): Promise<JSONContent> => await new Parser().editParse(markdown);
const write = async (editTree: JSONContent): Promise<string> => await new MarkdownFormatter().render(editTree);

const doc = (attrs: Record<string, unknown>): JSONContent => ({
	type: "doc",
	content: [{ type: "diagrams", attrs }],
});

const firstNode = (editTree: JSONContent) => editTree.content[0];

describe("A diagram written in the article", () => {
	describe("keeps its markup through a save", () => {
		test("a bare diagram writes no markup", async () => {
			const markdown = await write(doc({ content: "graph TD;\n  A-->B;", diagramName: "Mermaid" }));
			expect(markdown).toBe("```mermaid\ngraph TD;\n  A-->B;\n```");
		});

		test("title, width and float go into the info string", async () => {
			const markdown = await write(
				doc({
					content: "graph TD;\n  A-->B;",
					diagramName: "Mermaid",
					title: "Схема обмена",
					scale: "476px",
					float: "left",
				}),
			);
			expect(markdown).toBe('```mermaid {title="Схема обмена" scale=476px float=left}\ngraph TD;\n  A-->B;\n```');
		});

		test("what was written is read back", async () => {
			const node = firstNode(
				await read('```mermaid {title="Схема обмена" scale=476px float=left}\ngraph TD;\n  A-->B;\n```'),
			);
			expect(node.type).toBe("diagrams");
			expect(node.attrs).toMatchObject({
				content: "graph TD;\n  A-->B;",
				diagramName: "Mermaid",
				title: "Схема обмена",
				scale: "476px",
				float: "left",
			});
		});

		test("a second save changes nothing", async () => {
			const markdown = '```mermaid {title="Схема обмена" scale=476px float=left}\ngraph TD;\n  A-->B;\n```';
			expect(await write(await read(markdown))).toBe(markdown);
		});

		test("PlantUML works the same way", async () => {
			const markdown = "```plant-uml {scale=476px}\n@startuml\nA -> B\n@enduml\n```";
			expect(await write(await read(markdown))).toBe(markdown);
		});
	});

	describe("migrates the title Gramax used to write after a colon", () => {
		test("the old form is read", async () => {
			const node = firstNode(await read("```mermaid:Схема обмена\ngraph TD;\n  A-->B;\n```"));
			expect(node.attrs).toMatchObject({ title: "Схема обмена", diagramName: "Mermaid" });
		});

		test("saving rewrites it into braces", async () => {
			const markdown = await write(await read("```mermaid:Схема обмена\ngraph TD;\n  A-->B;\n```"));
			expect(markdown).toBe('```mermaid {title="Схема обмена"}\ngraph TD;\n  A-->B;\n```');
		});
	});

	describe("survives backticks in its own body", () => {
		const body = 'graph TD;\n  A["a ``` b"]-->B;';

		test("the fence grows past the longest run inside", async () => {
			expect(await write(doc({ content: body, diagramName: "Mermaid" }))).toBe(
				`\`\`\`\`mermaid\n${body}\n\`\`\`\``,
			);
		});

		test("and the body comes back whole", async () => {
			const markdown = await write(doc({ content: body, diagramName: "Mermaid" }));
			expect(firstNode(await read(markdown)).attrs).toMatchObject({ content: body });
		});
	});

	describe("does not disturb a diagram that lives in a file", () => {
		test("a node with a path is still written as a tag", async () => {
			const markdown = await write(
				doc({ src: "./x.mermaid", diagramName: "Mermaid", title: "Схема", width: "780px", height: "360px" }),
			);
			expect(markdown).toContain("./x.mermaid");
			expect(markdown).not.toContain("```");
		});
	});
});

describe("A code block", () => {
	test("grows its fence past the longest run inside", async () => {
		const body = "```mermaid\ngraph TD;\n```";
		const markdown = await write({
			type: "doc",
			content: [{ type: "code_block", attrs: { language: "markdown" }, content: [{ type: "text", text: body }] }],
		});
		expect(markdown).toBe(`\`\`\`\`markdown\n${body}\n\`\`\`\``);
	});
});
