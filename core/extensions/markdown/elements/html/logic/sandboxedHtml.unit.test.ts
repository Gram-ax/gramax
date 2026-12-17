import { sandboxedHtmlDocument } from "./sandboxedHtml";

const policy = (html: string) =>
	new DOMParser()
		.parseFromString(html, "text/html")
		.querySelector<HTMLMetaElement>('meta[http-equiv="Content-Security-Policy"]').content;

test("article HTML keeps external frames blocked by default", () => {
	const csp = policy(sandboxedHtmlDocument("<p>Article</p>", undefined, "article-html"));
	expect(csp).toContain("default-src 'none'");
	expect(csp).not.toContain("frame-src");
});

test("widget HTML allows HTTPS frames while keeping other resource restrictions", () => {
	const csp = policy(sandboxedHtmlDocument("<p>Widget</p>", undefined, undefined, { allowExternalFrames: true }));
	expect(csp).toContain("frame-src https:;");
	expect(csp).toContain("default-src 'none';");
	expect(csp).toContain("script-src 'unsafe-inline';");
	expect(csp).toContain("img-src data: blob:;");
});
