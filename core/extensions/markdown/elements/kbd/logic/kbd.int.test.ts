import { getParserTestData } from "@ext/markdown/core/Parser/test/getParserTestData";
import type { JSONContent } from "@tiptap/core";

const parse = async (text: string) => {
	const { parser, parseContext } = await getParserTestData();
	const content = await parser.parse(text, parseContext, "requestURL.com");
	return {
		view: JSON.stringify(content.tree),
		html: parser.getHtml(content.tree, parseContext, "requestURL.com"),
	};
};

const findKbd = (node: JSONContent): JSONContent | null => {
	if (node.type === "kbd") return node;
	for (const child of node.content ?? []) {
		const found = findKbd(child);
		if (found) return found;
	}
	return null;
};

describe("kbd HTML tag parsing (gh#814)", () => {
	test("<kbd>Enter</kbd> keeps its text and drops no closing tag", async () => {
		const { view, html } = await parse("Press <kbd>Enter</kbd> to confirm.");

		const parsed = JSON.parse(view);
		const kbd = findKbd(parsed);
		expect(kbd).not.toBeNull();
		expect(kbd?.attrs?.text).toBe("Enter");

		// the closing tag must not leak into the output as raw text
		expect(view).not.toContain("[/kbd]");
		expect(html).not.toContain("[/kbd]");
		expect(html).toContain(">Enter</kbd>");
	});
});
