import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import renderTableDBHtml from "@ext/tableDB/renderTableDBHtml";
import type { Root } from "react-dom/client";

const mockRoots: Root[] = [];

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "web",
}));

jest.mock("react-dom/client", () => {
	const actual = jest.requireActual("react-dom/client");
	return {
		...actual,
		createRoot: (container: Element) => {
			const root = actual.createRoot(container);
			jest.spyOn(root, "unmount");
			mockRoots.push(root);
			return root;
		},
	};
});

describe("renderTableDBHtml in the browser", () => {
	test("renders each link in its own root and unmounts every root", async () => {
		const parser = new MarkdownParser();
		const { tree } = await parser.parse(
			"See [docs](https://example.com/docs) and [guide](https://example.com/guide)",
		);

		const html = renderTableDBHtml(tree);

		expect(html).toBe(
			'<article><p>See <a data-component="link" href="https://example.com/docs" rel="noopener" target="_blank">docs</a>' +
				' and <a data-component="link" href="https://example.com/guide" rel="noopener" target="_blank">guide</a></p></article>',
		);
		expect(mockRoots).toHaveLength(2);
		for (const root of mockRoots) expect(root.unmount).toHaveBeenCalledTimes(1);
		expect(console.error).not.toHaveBeenCalled();
	});
});
