import { isUnchangedContent } from "@components/Article/ArticleUpdater/isUnchangedContent";
import Path from "@core/FileProvider/Path/Path";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import ArticleScopes from "@ext/articleProvider/logic/ArticleScopes";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import TestContext from "@ext/markdown/core/Parser/ParserContext/TestContext";

const parser = new MarkdownParser();
const formatter = new MarkdownFormatter();

const articlePath = new Path("catalog/article.md");
const catalog = {
	basePath: new Path("catalog"),
	articleScopes: new ArticleScopes(),
	customProviders: {
		fragmentProvider: { getArticle: () => undefined },
		commentProvider: { assignComment: () => undefined },
	},
	findArticleByItemRef: () => ({ ref: { path: articlePath } }),
} as unknown as ReadonlyCatalog;

class SyntaxContext extends TestContext {
	constructor(private readonly _syntax: Syntax) {
		super({ path: articlePath, storageId: "" }, catalog, null, parser, formatter);
	}

	override getProp(name?: string) {
		return name === "syntax" ? this._syntax : {};
	}
}

const TABS = [
	"<tabs>",
	"",
	'<tab name="First">',
	"",
	"## First heading",
	"",
	"First text",
	"",
	"</tab>",
	"",
	'<tab name="Second" icon="star">',
	"",
	"## Second heading",
	"",
	"Second text",
	"",
	"</tab>",
	"",
	"</tabs>",
	"",
].join("\n");

describe.each([Syntax.xml, Syntax.legacy])("Tabs round trip in %s", (syntax) => {
	test("tabs survive save and reparse", async () => {
		const context = new SyntaxContext(syntax);
		const opened = (await parser.parse(TABS, context)).editTree;
		const shown = getSchema().nodeFromJSON(structuredClone(opened));

		const saved = await formatter.render(structuredClone(opened), context);
		const reparsed = (await parser.parse(saved, context)).editTree;

		expect(saved).toContain("Second text");
		expect(isUnchangedContent(shown, reparsed)).toBe(true);
	});
});
