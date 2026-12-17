/** @jest-environment node */
import { parseContentLinkUrl, toReadOnlyTarget } from "./parseContentLinkUrl";

// Origins that count as "ours": window.location.origin, getClientDomain(webEditorUrl), GRAMAX_EDITOR_URL.
const OWN = { locationOrigin: "http://localhost:5173", webEditorOrigin: "https://docs.company.ru" };

describe("parseContentLinkUrl", () => {
	test("empty input → empty", () => {
		expect(parseContentLinkUrl("", OWN)).toEqual({ kind: "empty" });
		expect(parseContentLinkUrl("   ", OWN)).toEqual({ kind: "empty" });
	});

	test.each([
		["http://localhost:5173/catalog/article?x=1#h", "/catalog/article?x=1#h"],
		["https://docs.company.ru/catalog/article", "/catalog/article"],
		["https://app.gram.ax/catalog/article", "/catalog/article"],
	])("own origin %s → internal path %s", (url, path) => {
		expect(parseContentLinkUrl(url, OWN)).toEqual({ kind: "internal", path });
	});

	test("a path that already starts with / is internal as is", () => {
		expect(parseContentLinkUrl("/catalog/article", OWN)).toEqual({ kind: "internal", path: "/catalog/article" });
	});

	test.each([
		["https://example.com/a", "https"],
		["http://example.com/a", "http"],
		["tg://resolve?domain=gramax", "tg"],
		["mailto:team@example.com", "mailto"],
	])("foreign %s → external %s", (url, scheme) => {
		expect(parseContentLinkUrl(url, OWN)).toMatchObject({ kind: "external", url, scheme });
	});

	test.each(["javascript:alert(1)", "data:text/html,<b>x</b>", "ftp://example.com"])("%s → invalid", (url) => {
		expect(parseContentLinkUrl(url, OWN)).toEqual({ kind: "invalid" });
	});
});

describe("toReadOnlyTarget", () => {
	const editorPath = "/gitlab.example.com/dr/gramax-board/master/-/epic/home-widgets";

	test("a path of the editor becomes the path of the read-only site", () => {
		expect(toReadOnlyTarget({ kind: "internal", path: editorPath })).toEqual({
			kind: "internal",
			path: "/gramax-board/epic/home-widgets",
		});
	});

	test("the query and the hash stay", () => {
		expect(toReadOnlyTarget({ kind: "internal", path: `${editorPath}?x=1#part` })).toEqual({
			kind: "internal",
			path: "/gramax-board/epic/home-widgets?x=1#part",
		});
	});

	test("a path of the read-only site stays", () => {
		expect(toReadOnlyTarget({ kind: "internal", path: "/gramax-board/epic/home-widgets" })).toEqual({
			kind: "internal",
			path: "/gramax-board/epic/home-widgets",
		});
	});

	test("an external address stays", () => {
		const target = parseContentLinkUrl("https://example.com/a", OWN);
		expect(toReadOnlyTarget(target)).toBe(target);
	});
});
