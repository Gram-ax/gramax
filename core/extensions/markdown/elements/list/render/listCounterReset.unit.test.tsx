import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import Renderer from "@ext/markdown/core/render/components/Renderer";
import CustomListItem from "@ext/markdown/elements/list/edit/models/listItem/model/listItem";
import CustomOrderList from "@ext/markdown/elements/list/edit/models/orderList/model/customOrderList";
import { HTMLOrderedList } from "@ext/markdown/elements/list/render/HTMLLists";
import OrderList from "@ext/markdown/elements/list/render/OrderList";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { getSchema } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { DOMSerializer } from "@tiptap/pm/model";
import { renderToStaticMarkup } from "react-dom/server";

describe("Ordered list start number in the article markup", () => {
	test.each([
		[7, '<ol start="7" style="counter-reset:listitem 6"></ol>'],
		[0, '<ol start="0" style="counter-reset:listitem -1"></ol>'],
		[1, "<ol></ol>"],
	])("read mode renders start %s as the counter start", (start, html) => {
		expect(renderToStaticMarkup(<OrderList start={start} />)).toBe(html);
	});

	test.each([
		[7, '<ol data-component="ordered-list" start="7" style="counter-reset:listitem 6"></ol>'],
		[1, '<ol data-component="ordered-list"></ol>'],
	])("HTML API renders start %s as the counter start", (start, html) => {
		expect(renderToStaticMarkup(<HTMLOrderedList start={start} />)).toBe(html);
	});

	test.each([
		["negative integer", -1, '<ol start="0" style="counter-reset:listitem -1"></ol>'],
		["string of digits", "7", '<ol start="7" style="counter-reset:listitem 6"></ol>'],
		["past the domain", 1e12, '<ol start="999999999" style="counter-reset:listitem 999999998"></ol>'],
		["null", null, "<ol></ol>"],
		["undefined", undefined, "<ol></ol>"],
	])("read mode keeps a start outside the domain inside it, as the editor does: %s", (_, start, html) => {
		expect(renderToStaticMarkup(<OrderList start={start} />)).toBe(html);
		expect(renderToStaticMarkup(<HTMLOrderedList start={start} />)).toBe(
			html.replace("<ol", '<ol data-component="ordered-list"'),
		);
	});
});

describe("Ordered list start number in the editor markup", () => {
	const schema = getSchema([Document, Paragraph, Text, CustomListItem, CustomOrderList]);
	const serialize = (start: unknown) =>
		DOMSerializer.fromSchema(schema).serializeNode(
			schema.nodeFromJSON({
				type: "orderedList",
				attrs: { start },
				content: [{ type: "listItem", content: [{ type: "paragraph" }] }],
			}),
		) as HTMLElement;

	test("list started at 7 carries the start attribute and the counter start", () => {
		const ol = serialize(7);
		expect(ol.getAttribute("start")).toBe("7");
		expect(ol.style.counterReset).toBe("listitem 6");
	});

	test("list started at 1 renders as before", () => {
		const ol = serialize(1);
		expect(ol.hasAttribute("start")).toBe(false);
		expect(ol.getAttribute("style")).toBeNull();
	});

	test.each([
		["past the domain", 1e12, "999999999", "listitem 999999998"],
		["negative integer", -5, "0", "listitem -1"],
		["string of digits", "7", "7", "listitem 6"],
	])("a start outside the domain is kept inside it in the attribute too: %s", (_, start, attribute, counterReset) => {
		const ol = serialize(start);
		expect(ol.getAttribute("start")).toBe(attribute);
		expect(ol.style.counterReset).toBe(counterReset);
	});

	test.each([
		["string of one", "1"],
		["fraction", 1.5],
		["not a number", "abc"],
	])("a start that means no number renders as before: %s", (_, start) => {
		const ol = serialize(start);
		expect(ol.hasAttribute("start")).toBe(false);
		expect(ol.getAttribute("style")).toBeNull();
	});
});

describe("Ordered list start number in the Markdoc markup (md blocks)", () => {
	const html = async (markdown: string) =>
		renderToStaticMarkup(
			<>{Renderer(await new MarkdownParser().parseRenderableTreeNode(markdown), { components: {} })}</>,
		);

	test("list started at 7 carries the start attribute and the counter start", async () => {
		expect(await html("7. a")).toContain('<ol depth="0" start="7" style="counter-reset:listitem 6">');
	});

	test("zero is a start number", async () => {
		expect(await html("0. a")).toContain('<ol depth="0" start="0" style="counter-reset:listitem -1">');
	});

	test("list started at 1 renders as before", async () => {
		const markup = await html("1. a");
		expect(markup).toContain('<ol depth="0">');
		expect(markup).not.toContain("start=");
	});
});
