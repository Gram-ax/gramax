import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import CustomListItem from "@ext/markdown/elements/list/edit/models/listItem/model/listItem";
import CustomOrderList from "@ext/markdown/elements/list/edit/models/orderList/model/customOrderList";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { getSchema, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import MarkdownIt from "markdown-it";

const NBSP = String.fromCharCode(0xa0);
const parser = new MarkdownParser();
const formatter = new MarkdownFormatter();

const listOf = (start: unknown, ...items: string[]): JSONContent => ({
	type: "doc",
	content: [
		{
			type: "orderedList",
			attrs: { start, tight: true },
			content: items.map((text) => ({
				type: "listItem",
				content: [{ type: "paragraph", content: [{ type: "text", text }] }],
			})),
		},
	],
});

const roundTrip = async (markdown: string) => {
	const tree = await parser.editParse(markdown);
	const rendered = await formatter.render(tree);
	const treeAgain = await parser.editParse(rendered);
	return { tree, rendered, treeAgain };
};

describe("Ordered list start number survives the article → editor → article path", () => {
	test("editor schema keeps the start number parsed from markdown", async () => {
		const tree = await parser.editParse("7. a");
		const schema = getSchema([Document, Paragraph, Text, CustomListItem, CustomOrderList]);

		expect(schema.nodeFromJSON(tree).firstChild.attrs.start).toBe(7);
	});

	test("serializer writes the start number held by the editor", async () => {
		expect(await formatter.render(listOf(7, "a"))).toBe("7. a");
	});
});

describe("Ordered list start number round-trips through markdown", () => {
	test.each([
		["flat list", "7. a"],
		["nested list after a blank line", "1. a\n\n   3. b"],
		["zero is a number", "0. a"],
		["three-digit marker with a nested paragraph", "100. a\n\n     b"],
		["three-digit marker with a nested list", "100. a\n     - b"],
		["two items at the top of the domain", "999999999. a\n999999999. b"],
	])("%s", async (_, markdown) => {
		const { tree, treeAgain } = await roundTrip(markdown);
		expect(treeAgain).toEqual(tree);
	});

	test("parsed start numbers are numbers", async () => {
		const flat = await parser.editParse("7. a");
		expect(flat.content[0].attrs).toMatchObject({ start: 7 });

		const nested = await parser.editParse("1. a\n\n   3. b");
		expect(nested.content[0].content[0].content[1].attrs).toMatchObject({ start: 3 });

		const zero = await parser.editParse("0. a");
		expect(zero.content[0].attrs).toMatchObject({ start: 0 });
	});

	test("three-digit marker keeps nested content out of a code block", async () => {
		const { tree, rendered } = await roundTrip("100. a\n\n     b");
		expect(rendered).toBe("100. a\n\n     b");
		expect(JSON.stringify(tree)).not.toContain("code_block");
		expect(tree.content[0].content[0].content).toHaveLength(2);
	});

	test("empty first paragraph of a three-digit item round-trips from the tree", async () => {
		const tree: JSONContent = {
			type: "doc",
			content: [
				{
					type: "orderedList",
					attrs: { start: 100, tight: false },
					content: [
						{
							type: "listItem",
							attrs: { checked: null, isTaskItem: null },
							content: [
								{ type: "paragraph" },
								{ type: "paragraph", content: [{ type: "text", text: "b" }] },
							],
						},
					],
				},
			],
		};
		const rendered = await formatter.render(tree);
		expect(rendered).toBe(`100. ${NBSP}\n\n     b`);
		expect(await parser.editParse(rendered)).toEqual(tree);
	});
});

describe("Serializer keeps the start number inside the domain", () => {
	test.each([
		["negative integer", -1, "0. a"],
		["string of digits", "7", "7. a"],
		["null", null, "1. a"],
		["NaN", Number.NaN, "1. a"],
		["non-numeric string", "abc", "1. a"],
		["false", false, "1. a"],
		["array", [], "1. a"],
		["object", {}, "1. a"],
	])("%s", async (_, start, expected) => {
		expect(await formatter.render(listOf(start, "a"))).toBe(expected);
	});

	test("markers past the top of the domain repeat the last number", async () => {
		expect(await formatter.render(listOf(999999999, "a", "b"))).toBe("999999999. a\n999999999. b");
	});
});

describe("HTML block in markdown carries the start number", () => {
	test("<ol start> becomes a numeric start attribute and serializes with it", async () => {
		const tree = await parser.editParse('<ol start="7"><li>a</li><li>b</li></ol>');
		expect(tree.content[0]).toMatchObject({ type: "orderedList", attrs: { start: 7 } });
		expect(await formatter.render(tree)).toBe("7. a\n8. b");
	});
});

describe("Nested list with any start number written right under the item's text", () => {
	const articleWithoutBlankLine = "0. dfaasdfads\n   2. adsf\n   3. dasf\n   4.\n1. sadfads";

	const nestedLists = (markdown: string) =>
		new MarkdownIt().parse(markdown, {}).filter((token) => token.type === "ordered_list_open" && token.level > 0);

	test("article saved without a blank line opens with the nested list", async () => {
		const tree = await parser.editParse(articleWithoutBlankLine);
		const firstItem = tree.content[0].content[0];

		expect(firstItem.content[0]).toEqual({ type: "paragraph", content: [{ type: "text", text: "dfaasdfads" }] });
		expect(firstItem.content[1]).toMatchObject({ type: "orderedList", attrs: { start: 2 } });
		expect(firstItem.content[1].content).toHaveLength(3);
		expect(tree.content[0].content).toHaveLength(2);
	});

	test("saving the opened article keeps the nested list for Gramax and for CommonMark readers", async () => {
		const tree = await parser.editParse(articleWithoutBlankLine);
		const saved = await formatter.render(tree);

		expect(saved).toBe(`0. dfaasdfads\n\n   2. adsf\n   3. dasf\n   4. ${NBSP}\n1. sadfads`);
		expect(nestedLists(saved).map((token) => token.attrGet("start"))).toEqual([2]);
		expect(await formatter.render(await parser.editParse(saved))).toBe(saved);
	});

	test.each([
		["bulleted item", "- a\n  2. b\n- c"],
		["third level", "1. a\n   2. b\n      5. c\n2. d"],
		["list inside a note", ":::note\n\n1. a\n   2. b\n\n:::"],
		["empty first item", "1. a\n   1.\n   2. b"],
	])("%s opens with the nested list", async (_, markdown) => {
		expect(JSON.stringify(await parser.editParse(markdown))).not.toContain("soft_break");
	});

	test("a number under a paragraph outside a list stays text", async () => {
		const tree = await parser.editParse("Год\n2024. Итоги");
		expect(tree.content).toHaveLength(1);
		expect(tree.content[0].type).toBe("paragraph");
	});
});
