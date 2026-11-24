/** @jest-environment node */
import { parseWidgetHtml } from "./parseWidgetHtml";

describe("parseWidgetHtml", () => {
	test("rejects oversized malformed markup before scanning tags", () => {
		expect(parseWidgetHtml("<script".repeat(20_000))).toEqual({ kind: "invalid" });
		expect(parseWidgetHtml("<iframe".repeat(20_000))).toEqual({ kind: "invalid" });
	});
	test("blank code is empty", () => {
		expect(parseWidgetHtml("  \n ")).toEqual({ kind: "empty" });
	});

	test.each([
		"https://www.youtube.com/watch?v=jNQXAC9IVRw",
		"https://youtu.be/abc",
		"https://www.google.com/maps/embed?origin=mfe&pb=demo",
		"http://a.ru",
	])("a bare link stays text: %s", (url) => {
		expect(parseWidgetHtml(url)).toEqual({ kind: "html", html: url });
	});

	test.each([
		"https://www.youtube.com/watch?v=jNQXAC9IVRw",
		"https://www.youtube.com/embed/jNQXAC9IVRw",
		"https://www.google.com/maps/embed?origin=mfe&pb=demo",
	])("an explicit iframe keeps its source unchanged: %s", (src) => {
		expect(parseWidgetHtml(`<iframe src="${src}"></iframe>`)).toEqual({ kind: "frame", src });
	});

	test("the one iframe becomes a frame and the wrapper around it is dropped", () => {
		const code =
			'<div style="position:relative"><iframe width="1" src="https://example.com/a?x=1&amp;y=2"></iframe></div><script src="https://example.com/api.js"></script>';

		expect(parseWidgetHtml(code)).toEqual({
			kind: "frame",
			src: "https://example.com/a?x=1&y=2",
		});
	});

	test("text next to the iframe keeps the code html instead of being dropped", () => {
		const code = '<p>Demo of the new flow</p><iframe src="https://example.com/a"></iframe>';

		expect(parseWidgetHtml(code)).toEqual({ kind: "html", html: code });
	});

	test("reads single-quoted and unquoted src", () => {
		expect(parseWidgetHtml("<iframe src='https://a.ru/x'></iframe>")).toMatchObject({ src: "https://a.ru/x" });
		expect(parseWidgetHtml("<IFRAME SRC=https://a.ru/x></IFRAME>")).toMatchObject({ src: "https://a.ru/x" });
	});

	test("code without an iframe stays html", () => {
		expect(parseWidgetHtml("<p>Hi</p>")).toEqual({ kind: "html", html: "<p>Hi</p>" });
		expect(parseWidgetHtml("see https://a.ru")).toEqual({ kind: "html", html: "see https://a.ru" });
	});

	test.each([
		["two iframes", '<iframe src="https://a.ru"></iframe><iframe src="https://b.ru"></iframe>'],
		["an http iframe", '<iframe src="http://a.ru"></iframe>'],
		["an iframe without src", "<iframe></iframe>"],
	])("%s is invalid", (_, code) => {
		expect(parseWidgetHtml(code)).toEqual({ kind: "invalid" });
	});
});
