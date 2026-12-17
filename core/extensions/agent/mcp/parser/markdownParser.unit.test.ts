import { MarkdownDocumentParser } from "./markdownParser";

const READ_MAX_CHARS = 100;

jest.mock("../../core/agentConfig", () => ({
	agentConfig: { readMaxChars: READ_MAX_CHARS },
}));

describe("MarkdownDocumentParser", () => {
	test("splitFirstParagraph separates first paragraph from rest", () => {
		const result = MarkdownDocumentParser.splitFirstParagraph("Description\nline 2\n\n## Rules\n\nContent");

		expect(result).toEqual({
			firstParagraph: "Description\nline 2",
			rest: "## Rules\n\nContent",
		});
	});

	test("splitFirstParagraph returns empty rest for single paragraph", () => {
		const result = MarkdownDocumentParser.splitFirstParagraph("Only description");

		expect(result).toEqual({
			firstParagraph: "Only description",
			rest: "",
		});
	});

	test("getHeadingHierarchy builds stable ids and section line ranges", () => {
		const markdown = "# A\ntext\n## B\nmore\n# A\nfinal";
		const headings = MarkdownDocumentParser.getHeadingHierarchy(markdown);
		const first = headings[0]!;
		const child = first.children[0]!;
		const second = headings[1]!;

		expect([first.id, child.id, second.id]).toEqual(["a", "b", "a-1"]);
		expect([first.lineStart, child.lineStart, second.lineStart]).toEqual([1, 3, 5]);
		expect([first.lineEnd, child.lineEnd, second.lineEnd]).toEqual([4, 4, 6]);
	});

	test("getHeadingHierarchy takes ids and titles from article anchors in heading order", () => {
		const markdown = "## Итоги {#summary}\ntext\n### **Шаг** 2\n## Итоги";
		const anchors = [
			{ id: "summary", title: "Итоги" },
			{ id: "шаг-2", title: "Шаг 2" },
			{ id: "итоги", title: "Итоги" },
		];
		const headings = MarkdownDocumentParser.getHeadingHierarchy(markdown, true, anchors);

		expect(headings.map((h) => [h.id, h.title, h.lineStart, h.lineEnd])).toEqual([
			["summary", "Итоги", 1, 3],
			["итоги", "Итоги", 4, 4],
		]);
		expect(headings[0]!.children.map((h) => [h.id, h.title])).toEqual([["шаг-2", "Шаг 2"]]);
	});

	test("getHeadingHierarchy fails when article anchors do not match markdown headings", () => {
		expect(() => MarkdownDocumentParser.getHeadingHierarchy("## A\n## B", true, [{ id: "a", title: "A" }])).toThrow(
			"Article has 1 headings, but its markdown has 2.",
		);
	});

	test("getHeadingSectionMarkdown finds chapter by article anchor id", () => {
		const markdown = "## Итоги\nfirst\n## Итоги\nsecond";
		const anchors = [
			{ id: "итоги", title: "Итоги" },
			{ id: "итоги-1", title: "Итоги" },
		];

		expect(MarkdownDocumentParser.getHeadingSectionMarkdown(markdown, "итоги-1", true, anchors)).toBe(
			"## Итоги\nsecond",
		);
	});

	test("getHeadingHierarchy ignores hash lines inside code", () => {
		const markdown = "## A\n```bash\n# A\n```bash\n# A\n```\n    # A\ntext\n~~~~\n## A\n~~~~\n## B";
		const headings = MarkdownDocumentParser.getHeadingHierarchy(markdown);

		expect(headings.map((h) => [h.id, h.lineStart, h.lineEnd])).toEqual([
			["a", 1, 11],
			["b", 12, 12],
		]);
	});

	test("getHeadingHierarchy skips headings the article parser hides", () => {
		const markdown = [
			"## A",
			"<!--",
			"## H",
			"-->",
			"## B",
			"<pre>",
			"# H",
			"</pre>",
			"## C",
			"[html]",
			"# H",
			"[/html]",
			"## D",
			"<html>",
			"# H",
			"</html>",
			"## [include:./x.md]",
			"## E",
			'<comment id="1"><message>',
			"# H",
			"</message>",
			"t</comment>",
			"## F",
		].join("\n");
		const headings = MarkdownDocumentParser.getHeadingHierarchy(markdown);

		expect(headings.map((h) => [h.id, h.lineStart, h.lineEnd])).toEqual([
			["a", 1, 4],
			["b", 5, 8],
			["c", 9, 12],
			["d", 13, 17],
			["e", 18, 22],
			["f", 23, 23],
		]);
	});

	test("getHeadingHierarchy reads closing hashes and skips setext headings like the article parser", () => {
		const markdown = "## Установка ##\nЗаголовок\n===\n## C#";
		const headings = MarkdownDocumentParser.getHeadingHierarchy(markdown);

		expect(headings.map((h) => h.title)).toEqual(["Установка", "C#"]);
	});

	test("getMarkdownForHeadingSection returns chapter markdown by heading id", () => {
		const markdown = "# A\ntext\n## B\nmore\n# A\nfinal";

		expect(MarkdownDocumentParser.getHeadingSectionMarkdown(markdown, "b")).toBe("## B\nmore");
		expect(() => MarkdownDocumentParser.getHeadingSectionMarkdown(markdown, "missing")).toThrow();
	});

	test("applyHeadingSectionEdit replaces only the target chapter", () => {
		const markdown = "# A\ntext\n## B\nmore\n# A\nfinal";

		const next = MarkdownDocumentParser.applyHeadingSectionEdit(markdown, "b", "## B\nrewritten");
		expect(next).toBe("# A\ntext\n## B\nrewritten\n# A\nfinal");
		expect(() => MarkdownDocumentParser.applyHeadingSectionEdit(markdown, "missing", "## X")).toThrow();
	});

	test("applyHeadingSectionEdit indents a section written flat to the container it replaces", () => {
		const markdown = '<tabs>\n  <tab name="A">\n    ## B\n\n    old\n\n    ## C\n\n    kept\n  </tab>\n</tabs>';

		const next = MarkdownDocumentParser.applyHeadingSectionEdit(markdown, "b", "## B\n\nnew\n");
		expect(next).toBe('<tabs>\n  <tab name="A">\n    ## B\n\n    new\n\n    ## C\n\n    kept\n  </tab>\n</tabs>');
	});

	test("applyHeadingSectionEdit keeps a section already written at the container indent", () => {
		const markdown = '<tabs>\n  <tab name="A">\n    ## B\n    old\n    ## C\n  </tab>\n</tabs>';

		const next = MarkdownDocumentParser.applyHeadingSectionEdit(markdown, "b", "    ## B\n    new");
		expect(next).toBe('<tabs>\n  <tab name="A">\n    ## B\n    new\n    ## C\n  </tab>\n</tabs>');
	});

	test("applyHeadingSectionEdit leaves closing container tags and indented body of the last section in place", () => {
		const markdown = '<tabs>\n  <tab name="A">\n    ## B\n\n    old\n  </tab>\n</tabs>';

		const next = MarkdownDocumentParser.applyHeadingSectionEdit(
			markdown,
			"b",
			"## B\n\n    new\n  </tab>\n</tabs>",
		);
		expect(next).toBe('<tabs>\n  <tab name="A">\n    ## B\n\n    new\n  </tab>\n</tabs>');
	});

	test("applyHeadingSectionEdit measures tab indentation in columns", () => {
		const markdown = '<tabs>\n\t<tab name="A">\n\t\t## B\n\t\told\n\t</tab>\n</tabs>';

		const next = MarkdownDocumentParser.applyHeadingSectionEdit(
			markdown,
			"b",
			"## B\nnew\n\tnested\n\t</tab>\n</tabs>",
		);
		expect(next).toBe('<tabs>\n\t<tab name="A">\n        ## B\n        new\n            nested\n\t</tab>\n</tabs>');
	});

	test("getHeadingHierarchy splits oversized section into chunks", () => {
		const body = "x".repeat(101);
		const markdown = `# Doc\n## Big\n${body}`;
		const doc = MarkdownDocumentParser.getHeadingHierarchy(markdown)[0]!;
		const chunks = doc.children;

		expect(doc.id).toBe("doc");
		expect(chunks).toHaveLength(3);
		expect(new Set(chunks.map((h) => h.id)).size).toBe(3);

		const contents = chunks.map((h) => MarkdownDocumentParser.getHeadingSectionMarkdown(markdown, h.id));
		expect(contents.every((c) => c.length <= READ_MAX_CHARS)).toBe(true);
		expect(contents[0]).toContain("## Big");
		expect(contents[1]).toHaveLength(100);
		expect(contents[2]).toHaveLength(1);
		expect(contents.slice(1).join("")).toBe(body);
	});

	test("getHeadingHierarchy exposes preamble before first heading in oversized document", () => {
		const markdown = `Intro text\n# A\n${"x".repeat(95)}`;
		const headings = MarkdownDocumentParser.getHeadingHierarchy(markdown);

		expect(headings[0]!.id).toBe("chunk~1");
		expect(headings[1]!.id).toBe("a");
		expect(MarkdownDocumentParser.getHeadingSectionMarkdown(markdown, "chunk~1")).toBe("Intro text");
	});

	test("getHeadingHierarchy splits oversized single line into char chunks", () => {
		const source = "x".repeat(250);
		const parts = MarkdownDocumentParser.getHeadingHierarchy(source);

		expect(parts).toHaveLength(3);
		expect(new Set(parts.map((h) => h.id)).size).toBe(3);

		const contents = parts.map((h) => MarkdownDocumentParser.getHeadingSectionMarkdown(source, h.id));
		expect(contents.map((c) => c.length)).toEqual([100, 100, 50]);
		expect(contents.every((c) => c.length <= READ_MAX_CHARS)).toBe(true);
		expect(contents.join("")).toBe(source);
	});

	test("getHeadingHierarchy splits headingless document into part chunks", () => {
		const source = `${"x".repeat(60)}\n${"y".repeat(60)}`;
		const parts = MarkdownDocumentParser.getHeadingHierarchy(source);

		expect(parts).toHaveLength(2);
		expect(new Set(parts.map((h) => h.id)).size).toBe(2);

		const contents = parts.map((h) => MarkdownDocumentParser.getHeadingSectionMarkdown(source, h.id));
		expect(contents.every((c) => c.length <= READ_MAX_CHARS)).toBe(true);
		expect(contents.join("\n")).toBe(source);
	});

	test.each(["     ", "\t ", "  \t"])("getCodeRanges detects indented code blocks with prefix %j", (indent) => {
		const source = `Intro\n\n${indent}[link](@copy/source/source#L1-L1)\n\nOutro`;
		const ranges = MarkdownDocumentParser.getCodeRanges(source);
		const linkOffset = source.indexOf("[link]");
		expect(ranges.some(({ start, end }) => start <= linkOffset && linkOffset < end)).toBe(true);
	});

	test("blockBoundaries excludes lines inside Markdoc containers", () => {
		const source = "Before\n\n{% table %}\n\n* H1\n\n---\n\n* C1\n\n{% /table %}\n\nAfter";
		const boundaries = new Set(MarkdownDocumentParser.blockBoundaries(source));
		expect(boundaries.has(source.indexOf("{% table %}"))).toBe(true);
		expect(boundaries.has(source.indexOf("* H1"))).toBe(false);
		expect(boundaries.has(source.indexOf("---"))).toBe(false);
		expect(boundaries.has(source.indexOf("* C1"))).toBe(false);
		expect(boundaries.has(source.indexOf("After"))).toBe(true);
	});
});
