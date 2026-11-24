/**
 * @jest-environment jsdom
 */

import scanTocItems from "@ext/navigation/article/logic/scanTocItems";

const heading = (level: number, id: string, title = id) =>
	`<h${level} id="${id}" data-toc-heading="">${title}</h${level}>`;

const tabsHtml = (active: number | null, bodies: string[]) =>
	`<div data-component="tabs"${active === null ? "" : ` data-active-tab="${active}"`}>${bodies
		.map((body, idx) => `<div class="tab" data-tab-index="${idx}">${body}</div>`)
		.join("")}</div>`;

const article = (html: string) => {
	const element = document.createElement("div");
	element.innerHTML = html;
	return element;
};

const urls = (items: { url: string; items: unknown[] }[]): unknown[] =>
	items.map((item) => (item.items.length ? [item.url, urls(item.items as typeof items)] : item.url));

describe("scanTocItems", () => {
	it("keeps headings outside tabs and in the active tab only", () => {
		const items = scanTocItems(
			article(
				heading(2, "before") + tabsHtml(1, [heading(2, "hidden"), heading(2, "shown")]) + heading(2, "after"),
			),
		);

		expect(urls(items)).toEqual(["#before", "#shown", "#after"]);
	});

	it("skips a heading of an active inner tab inside an inactive outer tab", () => {
		const inner = tabsHtml(1, [heading(3, "inner-hidden"), heading(3, "inner-active")]);
		const items = scanTocItems(article(tabsHtml(0, [heading(2, "outer-active"), inner])));

		expect(urls(items)).toEqual(["#outer-active"]);
	});

	it("skips a heading of an inactive inner tab inside the active outer tab", () => {
		const inner = tabsHtml(0, [heading(3, "inner-active"), heading(3, "inner-hidden")]);
		const items = scanTocItems(article(tabsHtml(0, [heading(2, "outer") + inner, heading(2, "outer-hidden")])));

		expect(urls(items)).toEqual([["#outer", ["#inner-active"]]]);
	});

	it("reads a level 1 body heading as level 2", () => {
		const items = scanTocItems(article(heading(1, "first") + heading(3, "child") + heading(2, "second")));

		expect(urls(items)).toEqual([["#first", ["#child"]], "#second"]);
	});

	it("ignores unmarked headings and levels deeper than 4", () => {
		const items = scanTocItems(article(`<h2 id="plain">Plain</h2>${heading(2, "marked")}${heading(5, "deep")}`));

		expect(urls(items)).toEqual(["#marked"]);
	});

	it("takes the title from the heading text", () => {
		const [item] = scanTocItems(article(heading(2, "x", "  Some <b>title</b> ")));

		expect(item.title).toBe("Some title");
	});

	it("nests embedded items under the preceding heading", () => {
		const embedded = `<div data-toc-items='[{"url":"#tag-a","title":"A","items":[]}]'></div>`;
		const [item] = scanTocItems(article(heading(2, "x") + embedded));

		expect(item.url).toBe("#x");
		expect(item.items).toMatchObject([{ url: "#tag-a", title: "A", items: [] }]);
	});

	it("skips embedded items of an inactive tab", () => {
		const embedded = `<div data-toc-items='[{"url":"#tag-a","title":"A","items":[]}]'></div>`;
		const items = scanTocItems(article(tabsHtml(0, [heading(2, "x"), embedded])));

		expect(urls(items)).toEqual(["#x"]);
	});

	it("keeps every heading of print markup", () => {
		const inner = tabsHtml(null, [heading(3, "inner-first"), heading(3, "inner-second")]);
		const items = scanTocItems(article(tabsHtml(null, [heading(2, "first"), heading(2, "second") + inner])));

		expect(urls(items)).toEqual(["#first", ["#second", ["#inner-first", "#inner-second"]]]);
	});
});
