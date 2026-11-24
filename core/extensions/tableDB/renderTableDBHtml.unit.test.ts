import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import renderTableDBHtml from "@ext/tableDB/renderTableDBHtml";

describe("renderTableDBHtml", () => {
	test("a markdown link in a table description renders as a clickable anchor", async () => {
		const { renderTree } = await new MarkdownParser().parse("See [docs](https://example.com/docs)");

		const html = renderTableDBHtml(renderTree);

		expect(html).toContain('href="https://example.com/docs"');
		expect(html).toMatch(/<a [^>]*>docs<\/a>/);
		expect(html).not.toContain("<Link");
	});
});
