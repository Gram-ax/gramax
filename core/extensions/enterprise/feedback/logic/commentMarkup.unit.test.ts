import type { JSONContent } from "@tiptap/core";
import { commentText, limitCommentContent } from "./commentMarkup";

const text = (value: string, marks?: JSONContent["marks"]): JSONContent => ({ type: "text", text: value, marks });
const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const link = (href: string) => [{ type: "link", attrs: { href } }];

describe("limitCommentContent", () => {
	test("keeps paragraphs, bold, italic, inline code, line breaks and lists", () => {
		const content = [
			paragraph(
				text("bold", [{ type: "strong" }]),
				text("italic", [{ type: "em" }]),
				{ type: "hard_break" },
				text("code", [{ type: "code" }]),
			),
			{
				type: "orderedList",
				attrs: { start: 1 },
				content: [{ type: "listItem", content: [paragraph(text("one"))] }],
			},
			{ type: "bulletList", content: [{ type: "listItem", content: [paragraph(text("two"))] }] },
		];

		expect(limitCommentContent(content)).toEqual(content);
	});

	test.each([["https://bank.ru/a"], ["http://bank.ru"], ["../other/article"], ["/docs/start"], ["#section"]])(
		"keeps the link %s",
		(href) => {
			const content = [paragraph(text("see", link(href)))];

			expect(limitCommentContent(content)).toEqual(content);
		},
	);

	test.each([
		["javascript:alert(1)"],
		["mailto:a@b.ru"],
		["//evil.example"],
		["data:text/html,x"],
		[" javascript:alert(1)"],
		["\u0001javascript:alert(1)"],
		["java\tscript:alert(1)"],
		["java\nscript:alert(1)"],
		[" //evil.example"],
		["\\\\evil.example"],
		["/\\evil.example"],
	])("leaves the text of the link %s without the link", (href) => {
		expect(limitCommentContent([paragraph(text("see", link(href)))])).toEqual([paragraph(text("see", []))]);
	});

	test("drops the marks a comment does not show", () => {
		const content = [paragraph(text("x", [{ type: "strong" }, { type: "highlight" }, { type: "s" }]))];

		expect(limitCommentContent(content)).toEqual([paragraph(text("x", [{ type: "strong" }]))]);
	});

	test("shows any other block as a paragraph of its text", () => {
		const content = [
			{ type: "heading", attrs: { level: 1 }, content: [text("Title")] },
			{ type: "code_block", content: [text("rm -rf /")] },
			{
				type: "table",
				content: [{ type: "tableRow", content: [{ type: "tableCell", content: [paragraph(text("cell"))] }] }],
			},
			{ type: "image", attrs: { src: "x.png" } },
		];

		expect(limitCommentContent(content)).toEqual([
			paragraph(text("Title")),
			paragraph(text("rm -rf /")),
			paragraph(text("cell")),
		]);
	});

	test("shows an inline element as its text, inside the paragraph", () => {
		const content = [paragraph(text("a "), { type: "inlineMd_component", content: [text("b")] })];

		expect(limitCommentContent(content)).toEqual([paragraph(text("a "), text("b"))]);
	});
});

describe("commentText", () => {
	test("joins the words of all blocks and squeezes the spaces", () => {
		const content = [
			{
				type: "paragraph",
				content: [
					{ type: "text", text: "Open  the" },
					{ type: "text", text: " deposit", marks: [{ type: "strong" }] },
				],
			},
			{
				type: "bulletList",
				content: [
					{
						type: "listItem",
						content: [{ type: "paragraph", content: [{ type: "text", text: "in the app" }] }],
					},
				],
			},
		];

		expect(commentText(content)).toBe("Open the deposit in the app");
	});

	test("does not split a word that has markup in the middle, and keeps the blocks apart", () => {
		const content = [
			{
				type: "paragraph",
				content: [
					{ type: "text", text: "При", marks: [{ type: "strong" }] },
					{ type: "text", text: "вет" },
					{ type: "hard_break" },
					{ type: "text", text: "мир" },
				],
			},
			{ type: "paragraph", content: [{ type: "text", text: "второй" }] },
		];

		expect(commentText(content)).toBe("Привет мир второй");
	});

	test("is empty for a comment without text", () => {
		expect(commentText([{ type: "paragraph" }])).toBe("");
	});
});
