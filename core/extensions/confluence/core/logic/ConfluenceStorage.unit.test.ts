import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type FileStructure from "@core/FileStructue/FileStructure";
import ConfluenceStorage from "@ext/confluence/core/logic/ConfluenceStorage";
import type { ConfluenceArticleTree } from "@ext/confluence/core/model/ConfluenceArticle";
import type ConfluenceConverter from "@ext/confluence/core/model/ConfluenceConverter";

describe("ConfluenceStorage failed conversion", () => {
	test.each(["/display/SPACE/Page", "/wiki/confluence/display/SPACE/Page"])(
		"preserves the original article link %s",
		async (linkUi) => {
			const write = jest.fn();
			const article: ConfluenceArticleTree = {
				id: "1",
				title: "Page",
				domain: "https://example.com/wiki/confluence",
				linkUi,
				content: "<p>Page</p>",
				children: [],
			};
			const converter: ConfluenceConverter = {
				convert: async () => {
					throw new Error("Unsupported content");
				},
			};
			const fs = { serialize: ({ content }) => content } as FileStructure;
			const fp = { write } as unknown as FileProvider;

			await ConfluenceStorage.processNode(article, new Path("catalog"), null, converter, fs, fp);

			const content = write.mock.calls[0][1] as string;
			expect(content).toContain("https://example.com/wiki/confluence/display/SPACE/Page");
			expect(content).not.toContain("/wiki/confluence/wiki/confluence/");
		},
	);
});
