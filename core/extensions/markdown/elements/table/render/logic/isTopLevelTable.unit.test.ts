import isTopLevelTable from "./isTopLevelTable";

const tableMarkup = '<div><div><div data-wrapper="table"><table></table></div></div></div>';
const fragment = (content: string) => `<div data-component="fragment">${content}</div>`;
const editorFragment = (content: string) =>
	`<div class="react-renderer node-fragment"><div data-node-view-wrapper><div class="block-comment-view">${fragment(content)}</div></div></div>`;

const check = (markup: string) => {
	const container = document.createElement("div");
	container.innerHTML = markup;
	return isTopLevelTable(container.querySelector('[data-wrapper="table"] table'));
};

describe("tables that use the article's available width", () => {
	test("includes a table directly in an article", () => {
		expect(check(`<article>${tableMarkup}</article>`)).toBe(true);
	});

	test("includes a table in a top-level fragment in read mode", () => {
		expect(check(`<article>${fragment(tableMarkup)}</article>`)).toBe(true);
	});

	test("includes a table in a top-level fragment in the editor, including its comment wrapper", () => {
		expect(check(`<div class="ProseMirror">${editorFragment(tableMarkup)}</div>`)).toBe(true);
	});

	test("includes a table in nested fragments", () => {
		expect(check(`<article>${fragment(fragment(tableMarkup))}</article>`)).toBe(true);
	});

	test.each([
		`<article><blockquote>${fragment(tableMarkup)}</blockquote></article>`,
		`<article>${fragment(`<blockquote>${tableMarkup}</blockquote>`)}</article>`,
		`<article><ul><li>${fragment(tableMarkup)}</li></ul></article>`,
		`<article>${fragment(`<table><tbody><tr><td>${tableMarkup}</td></tr></tbody></table>`)}</article>`,
	])("keeps a table inside a bounded content block: %s", (markup) => {
		expect(check(markup)).toBe(false);
	});
});
