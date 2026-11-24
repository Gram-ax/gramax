import type { RenderableTreeNode } from "@ext/markdown/core/render/logic/Markdoc";
import Tag from "@ext/markdown/core/render/logic/Markdoc/src/ast/tag";
import type { Content } from "./Article";
import { dropLeadingHeader, leadingHeader } from "./leadingHeader";

const renderOnly = (children: RenderableTreeNode[], level = 1): Content => ({
	parsedContext: undefined,
	editTree: undefined,
	renderTree: new Tag("article", {}, [new Tag("Heading", { level }, children), new Tag("p", {}, ["Body"])]),
	dependencies: { list: [], complete: true },
});

describe("leadingHeader of a render tree", () => {
	it.each<{ name: string; children: RenderableTreeNode[]; expected: string | null }>([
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
	])("reads $name as the title", ({ children, expected }) => {
		expect(leadingHeader(renderOnly(children))).toBe(expected);
	});

	it("takes the heading out of the render tree", () => {
		const content = renderOnly([new Tag("strong", {}, ["Title"])]);

		dropLeadingHeader(content);

		expect(content.renderTree).toEqual(new Tag("article", {}, [new Tag("p", {}, ["Body"])]));
	});

	it("leaves lower-level headings unchanged", () => {
		const content = renderOnly(["Title"], 2);

		expect(leadingHeader(content)).toBeNull();
		dropLeadingHeader(content);
		expect((content.renderTree as Tag).children).toHaveLength(2);
	});
});
