import getApp from "@app/node/app";
import Context from "@app/test/TestContext";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import TestContext from "@ext/markdown/core/Parser/ParserContext/TestContext";
import getItemRef from "@ext/workspace/test/getItemRef";

/**
 * The golden file of the standard format: an article holding one instance of every supported node
 * and inline markup. Saving it must not change a single byte — the strongest form of the
 * idempotency invariant, and the place a newly supported node gets its standard layout pinned.
 */
class XmlSyntaxContext extends TestContext {
	getProp(propName: string) {
		return propName === "syntax" ? Syntax.xml : super.getProp(propName);
	}
}

const GOLDEN_ARTICLE = "category/standardArticle.md";

const readGoldenArticle = async () => {
	const app = await getApp();
	const catalog = await app.wm.current().getCatalog("MarkdownCatalog", new Context());
	const itemRef = getItemRef(catalog, GOLDEN_ARTICLE);
	const fp = app.wm.current().getFileProvider();
	const context = new XmlSyntaxContext(itemRef, catalog, fp, app.parser, app.formatter);
	const article = catalog.findArticleByItemRef(itemRef);

	return { parser: app.parser, context, content: await article.getContent() };
};

describe("Article of all elements in the standard format", () => {
	test("saving the article changes not a single byte", async () => {
		const { parser, context, content } = await readGoldenArticle();

		const { editTree } = await parser.parse(content, context);
		expect(await new MarkdownFormatter().render(editTree, context)).toEqual(content);
	});
});
