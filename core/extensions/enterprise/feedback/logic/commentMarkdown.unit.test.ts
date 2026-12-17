import type Application from "@app/types/Application";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import ArticleScopes from "@ext/articleProvider/logic/ArticleScopes";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import TestContext from "@ext/markdown/core/Parser/ParserContext/TestContext";
import type { JSONContent } from "@tiptap/core";
import { commentMarkdown } from "./commentMarkdown";

const articlePath = new Path("catalog/article.md");
const catalog = {
	basePath: new Path("catalog"),
	articleScopes: new ArticleScopes(),
	props: { language: "ru" },
	customProviders: {
		fragmentProvider: { getArticle: () => undefined },
		commentProvider: { assignComment: () => undefined },
	},
	findArticleByItemRef: () => ({ ref: { path: articlePath } }),
} as unknown as ContextualCatalog;
const parser = new MarkdownParser();
const formatter = new MarkdownFormatter();
const app = {
	parserContextFactory: {
		fromArticle: async () =>
			new TestContext({ path: articlePath, storageId: "" }, catalog, null, parser, formatter),
	},
} as unknown as Application;

const markdown = () => commentMarkdown(app, { contentLanguage: "ru" } as never, catalog, {} as Article);

const text = (value: string, marks?: JSONContent["marks"]): JSONContent => ({ type: "text", text: value, marks });

describe("commentMarkdown", () => {
	test("writes the content of the comment field as markdown", async () => {
		const written = await markdown().write([
			{
				type: "paragraph",
				content: [text("Ставка ", undefined), text("8,5%", [{ type: "strong" }]), text(" годовых")],
			},
		]);

		expect(written).toBe("Ставка **8,5%** годовых");
	});

	test("reads the allowed markdown back into the same marks and lists", async () => {
		const content = await markdown().read("Открыть **вклад** и *быстро*, `код`\n\n- один\n- два");

		expect(JSON.stringify(content)).toContain('"type":"strong"');
		expect(JSON.stringify(content)).toContain('"type":"em"');
		expect(JSON.stringify(content)).toContain('"type":"code"');
		expect(content.map((node) => node.type)).toEqual(["paragraph", "bulletList"]);
	});

	test("shows a heading of the markdown as a paragraph of its text", async () => {
		const content = await markdown().read("# Заголовок");

		expect(content).toEqual([{ type: "paragraph", content: [{ type: "text", text: "Заголовок" }] }]);
	});

	test("keeps a web link and drops a script one to its text", async () => {
		const content = await markdown().read("[сайт](https://bank.ru) и [клик](javascript:alert(1))");
		const hrefs = (content[0].content ?? []).flatMap((node) => node.marks ?? []).map((mark) => mark.attrs?.href);

		expect(hrefs).toEqual(["https://bank.ru"]);
		expect(JSON.stringify(content)).toContain("клик");
	});
});
