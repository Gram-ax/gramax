import { MarkdownParser, type ParseSpec } from "@ext/markdown/core/edit/logic/Prosemirror/from_markdown";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";

describe("ProseMirror MarkdownParser", () => {
	test("parses tokens with synchronous attributes", async () => {
		const parser = createParser({ heading: { block: "heading", getAttrs: () => ({ level: 2 }) } });

		const document = await parser.parse([
			{ type: "heading_open" },
			{ type: "text", content: "Text" },
			{ type: "heading_close" },
		]);

		expect(document.toJSON()).toMatchObject({
			content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Text" }] }],
		});
	});

	test("waits for asynchronous attributes", async () => {
		const parser = createParser({
			heading: {
				block: "heading",
				getAttrs: async () => {
					await Promise.resolve();
					return { level: 3 };
				},
			},
		});

		const document = await parser.parse([
			{ type: "heading_open" },
			{ type: "text", content: "Text" },
			{ type: "heading_close" },
		]);

		expect(document.toJSON()).toMatchObject({
			content: [{ type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Text" }] }],
		});
	});

	// A sync conflict can cut an element in two: its close stays in the file, its open does not.
	test("skips a close whose open never came", async () => {
		const parser = createParser({ paragraph: { block: "paragraph" } });

		const document = await parser.parse([
			{ type: "paragraph_open", map: [0, 1] },
			{ type: "text", content: "Text" },
			{ type: "paragraph_close" },
			{ type: "paragraph_close", map: [524, 525] },
		]);

		expect(document.toJSON()).toMatchObject({
			content: [{ type: "paragraph", content: [{ type: "text", text: "Text" }] }],
		});
	});

	test("a close too many inside a node is skipped and the node ends at its own close", async () => {
		const parser = createParser({ paragraph: { block: "paragraph" }, blockquote: { block: "blockquote" } });

		const document = await parser.parse([
			{ type: "blockquote_open", map: [0, 3] },
			{ type: "paragraph_open", map: [0, 1] },
			{ type: "text", content: "First" },
			{ type: "paragraph_close" },
			{ type: "paragraph_close" },
			{ type: "paragraph_open", map: [2, 3] },
			{ type: "text", content: "Second" },
			{ type: "paragraph_close" },
			{ type: "blockquote_close" },
		]);

		expect(document.toJSON()).toMatchObject({
			content: [
				{
					type: "blockquote",
					content: [
						{ type: "paragraph", content: [{ type: "text", text: "First" }] },
						{ type: "paragraph", content: [{ type: "text", text: "Second" }] },
					],
				},
			],
		});
		expect(document.childCount).toBe(1);
	});

	// A stray close of another node must not close the node that is open: the editor would save the moved content.
	test("a stray close of another node inside a note keeps the content in the note", async () => {
		const parser = createParser({
			paragraph: { block: "paragraph" },
			note: { block: "note" },
			cut: { block: "cut" },
		});

		const document = await parser.parse([
			{ type: "note_open", map: [0, 7] },
			{ type: "paragraph_open", map: [1, 2] },
			{ type: "text", content: "Before" },
			{ type: "paragraph_close" },
			{ type: "cut_close", map: [3, 4] },
			{ type: "paragraph_open", map: [5, 6] },
			{ type: "text", content: "After" },
			{ type: "paragraph_close" },
			{ type: "note_close" },
			{ type: "paragraph_open", map: [8, 9] },
			{ type: "text", content: "Tail" },
			{ type: "paragraph_close" },
		]);

		expect(document.toJSON()).toMatchObject({
			content: [
				{
					type: "note",
					content: [
						{ type: "paragraph", content: [{ type: "text", text: "Before" }] },
						{ type: "paragraph", content: [{ type: "text", text: "After" }] },
					],
				},
				{ type: "paragraph", content: [{ type: "text", text: "Tail" }] },
			],
		});
		expect(document.childCount).toBe(2);
		expect(document.child(0).childCount).toBe(2);
	});
});

function createParser(tokens: Record<string, ParseSpec>): MarkdownParser {
	return new MarkdownParser(getSchema(), undefined, tokens);
}
