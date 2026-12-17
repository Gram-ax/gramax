import type { JSONContent } from "@tiptap/core";
import type { Content } from "./Article";
import { dropLeadingHeader, leadingHeader } from "./leadingHeader";

const text = (value: string, ...marks: string[]): JSONContent => ({
	type: "text",
	text: value,
	...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});

const withHeading = (children: JSONContent[], level = 1): Content => ({
	parsedContext: undefined,
	tree: {
		type: "doc",
		content: [
			{ type: "heading", attrs: { level }, content: children },
			{ type: "paragraph", content: [text("Body")] },
		],
	},
	dependencies: { list: [], complete: true },
});

describe("leadingHeader of an article tree", () => {
	it.each<{ name: string; children: JSONContent[]; expected: string | null }>([
		{ name: "plain text", children: [text("Title")], expected: "Title" },
		{ name: "bold text", children: [text("Title", "strong")], expected: "Title" },
		{ name: "linked text", children: [text("Title", "link")], expected: "Title" },
		{
			name: "mixed nested formatting",
			children: [text("Prefix "), text("bold", "strong", "em"), text(" suffix")],
			expected: "Prefix bold suffix",
		},
		{ name: "empty heading", children: [], expected: null },
	])("reads $name as the title", ({ children, expected }) => {
		expect(leadingHeader(withHeading(children))).toBe(expected);
	});

	it("takes the heading out of the tree", () => {
		const content = withHeading([text("Title", "strong")]);

		dropLeadingHeader(content);

		expect(content.tree.content).toEqual([{ type: "paragraph", content: [text("Body")] }]);
	});

	it("leaves lower-level headings unchanged", () => {
		const content = withHeading([text("Title")], 2);

		expect(leadingHeader(content)).toBeNull();
		dropLeadingHeader(content);
		expect(content.tree.content).toHaveLength(2);
	});
});
