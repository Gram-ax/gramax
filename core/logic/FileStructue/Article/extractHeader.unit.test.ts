import type { RenderableTreeNode } from "@ext/markdown/core/render/logic/Markdoc";
import Tag from "@ext/markdown/core/render/logic/Markdoc/src/ast/tag";
import type { Content } from "./Article";
import { extractHeader } from "./extractHeader";

describe("extractHeader", () => {
	it.each<{ name: string; children: RenderableTreeNode[]; expected: string }>([
		{ name: "plain text", children: ["Title"], expected: "Title" },
		{ name: "bold text", children: [new Tag("strong", {}, ["Title"])], expected: "Title" },
		{
			name: "linked text",
			children: [new Tag("a", { href: "https://example.com" }, ["Title"])],
			expected: "Title",
		},
		{
			name: "mixed nested formatting",
			children: ["Prefix ", new Tag("strong", {}, [new Tag("em", {}, ["bold"])]), " suffix"],
			expected: "Prefix bold suffix",
		},
		{ name: "empty heading", children: [], expected: null },
		{ name: "empty formatted heading", children: [new Tag("strong")], expected: null },
		{ name: "null child", children: [null, "Title"], expected: "Title" },
	])("extracts $name and removes H1 from both trees", ({ children, expected }) => {
		const paragraph = { type: "paragraph" };
		const renderedParagraph = new Tag("p", {}, ["Body"]);
		const content: Content = {
			tocItems: [],
			parsedContext: undefined,
			editTree: {
				type: "doc",
				content: [{ type: "heading", attrs: { level: 1 } }, paragraph],
			},
			renderTree: new Tag("article", {}, [new Tag("Heading", { level: 1 }, children), renderedParagraph]),
		};

		expect(extractHeader(content)).toBe(expected);
		expect(content.editTree.content).toEqual([paragraph]);
		expect(content.renderTree).toEqual(new Tag("article", {}, [renderedParagraph]));
	});

	it("leaves lower-level headings unchanged", () => {
		const content: Content = {
			tocItems: [],
			parsedContext: undefined,
			editTree: { type: "doc", content: [{ type: "heading", attrs: { level: 2 } }] },
			renderTree: new Tag("article", {}, [new Tag("Heading", { level: 2 }, ["Title"])]),
		};

		expect(extractHeader(content)).toBeNull();
		expect(content.editTree.content).toHaveLength(1);
		expect((content.renderTree as Tag).children).toHaveLength(1);
	});
});
