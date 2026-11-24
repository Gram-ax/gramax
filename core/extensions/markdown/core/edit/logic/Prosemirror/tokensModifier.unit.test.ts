import Path from "@core/FileProvider/Path/Path";
import tokensModifier from "@ext/markdown/core/edit/logic/Prosemirror/tokensModifier";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import codeBlockToken from "@ext/markdown/elements/codeBlockLowlight/edit/model/token";

const parseContext = (resources: Path[]) =>
	({
		getCatalog: () => ({
			customProviders: {
				commentProvider: {
					assignComment: () => undefined,
					getFilePath: (articlePath: Path) =>
						new Path([articlePath.parentDirectoryPath.value, `${articlePath.name}.comments.yaml`]),
				},
			},
		}),
		getArticle: () => ({ ref: { path: new Path("catalog/article.md") } }),
		getResourceManager: () => ({
			rootPath: new Path(""),
			basePath: new Path("catalog"),
			set: (path: Path) => resources.push(path),
		}),
	}) as unknown as PrivateParserContext;

describe("tokensModifier", () => {
	test("a comment on a block makes the article's comments file its resource", async () => {
		const resources: Path[] = [];
		const tokens = tokensModifier(
			{ image: { node: "image", getAttrs: (tok) => ({ src: tok.attrs.src }) } },
			parseContext(resources),
		);

		await tokens.image.getAttrs({ attrs: { src: "./img.png", comment: { id: "1" } } } as never, [], 0);

		expect(resources.map((path) => path.value)).toEqual([expect.stringMatching(/(^|\/)article\.comments\.yaml$/)]);
	});

	test("an indented code block registers its comments file", async () => {
		const resources: Path[] = [];
		const tokens = tokensModifier({ code_block: codeBlockToken }, parseContext(resources));

		const attrs = await tokens.code_block.getAttrs({ attrs: [["comment", { id: "1" }]] } as never, [], 0);

		expect(attrs).toMatchObject({ comment: { id: "1" } });
		expect(resources.map((path) => path.value)).toEqual([expect.stringMatching(/(^|\/)article\.comments\.yaml$/)]);
	});

	test("a token with an attrs function registers its comments file", () => {
		const resources: Path[] = [];
		const tokens = tokensModifier(
			{ image: { node: "image", attrs: () => ({ src: "./img.png" }) } },
			parseContext(resources),
		);

		const attrs = (tokens.image.attrs as (tok: unknown) => unknown)({ attrs: { comment: { id: "1" } } });

		expect(attrs).toEqual({ src: "./img.png", comment: { id: "1" } });
		expect(resources.map((path) => path.value)).toEqual([expect.stringMatching(/(^|\/)article\.comments\.yaml$/)]);
	});

	test("a block without a comment does not register a comments file", async () => {
		const resources: Path[] = [];
		const tokens = tokensModifier({ code_block: codeBlockToken }, parseContext(resources));

		await tokens.code_block.getAttrs({ attrs: [] } as never, [], 0);

		expect(resources).toEqual([]);
	});
});
