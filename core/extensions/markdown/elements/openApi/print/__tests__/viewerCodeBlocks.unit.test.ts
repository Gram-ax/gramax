import { lineViewerCodeBlocks } from "@ext/markdown/elements/openApi/print/viewerCodeBlocks";

/**
 * The viewer's code panes on paper: an example or a code sample taller than a page has to be dealt out line by
 * line, the way the article's own code blocks are, and without losing its highlighting.
 */
const block = (html: string): HTMLElement => {
	const root = document.createElement("div");
	root.innerHTML = html;
	return root;
};

const lineTexts = (pre: Element | null): string[] =>
	[...(pre?.querySelectorAll(".child-wrapper > .code-line") ?? [])].map((line) => line.textContent ?? "");

describe("Viewer code panes on paper", () => {
	test("are split into the lines the code block paginator deals out", () => {
		const root = block(
			`<openapi-doc><pre class="code-block"><span class="hljs-punctuation">{</span>\n  <span class="hljs-attr">"a"</span>: 1\n}\n</pre></openapi-doc>`,
		);

		lineViewerCodeBlocks(root);

		expect(lineTexts(root.querySelector("pre"))).toEqual(["{", '  "a": 1', "}"]);
		expect(root.querySelector("pre > .child-wrapper")?.textContent).toBe('{\n  "a": 1\n}');
	});

	test("keep a token's highlighting on both sides of the line break inside it", () => {
		const root = block(
			`<openapi-doc><pre class="code-block"><span class="hljs-string">"first\nsecond"</span></pre></openapi-doc>`,
		);

		lineViewerCodeBlocks(root);

		const lines = [...root.querySelectorAll(".code-line")];
		expect(lines.map((line) => line.querySelector(".hljs-string")?.textContent)).toEqual(['"first', 'second"']);
	});

	test("give an empty line the height of a line", () => {
		const root = block(`<openapi-doc><pre class="code-block">a\n\nb</pre></openapi-doc>`);

		lineViewerCodeBlocks(root);

		expect(lineTexts(root.querySelector("pre"))).toEqual(["a", "​", "b"]);
	});

	test("leave code blocks outside the viewer and ones already split alone", () => {
		const root = block(
			`<pre class="code-block">outside\nthe viewer</pre><openapi-doc><pre class="code-block"><div class="child-wrapper"><span class="code-line">done</span></div></pre></openapi-doc>`,
		);

		lineViewerCodeBlocks(root);

		const [outside, done] = root.querySelectorAll("pre");
		expect(outside.querySelector(".child-wrapper")).toBeNull();
		expect(lineTexts(done)).toEqual(["done"]);
	});
});
