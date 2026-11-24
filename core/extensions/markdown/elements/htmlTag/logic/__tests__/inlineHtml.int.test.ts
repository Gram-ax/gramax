import getApp from "@app/node/app";
import Context from "@app/test/TestContext";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import TestContext from "@ext/markdown/core/Parser/ParserContext/TestContext";
import getItemRef from "@ext/workspace/test/getItemRef";

/**
 * What happens to HTML written inside an article.
 *
 * Most of it arrives by paste -- from Confluence, from Word, from a browser -- so what matters is
 * that nothing is lost silently and nothing takes the article down with it.
 */

class XmlSyntaxContext extends TestContext {
	getProp(propName: string) {
		return propName === "syntax" ? Syntax.xml : super.getProp(propName);
	}
}

const getContext = async () => {
	const app = await getApp();
	const catalog = await app.wm.current().getCatalog("MarkdownCatalog", new Context());
	const itemRef = getItemRef(catalog, "category/emptyArticle.md");
	const fp = app.wm.current().getFileProvider();
	return { app, context: new XmlSyntaxContext(itemRef, catalog, fp, app.parser, app.formatter) };
};

/** Reads the source into the article model and writes it back out. */
const save = async (markdown: string) => {
	const { app, context } = await getContext();
	const { editTree } = await app.parser.parse(markdown, context);
	return new MarkdownFormatter().render(editTree, context);
};

/** The HTML a reader gets: what the static site and the doc portal serve. */
const toHtml = async (markdown: string) => {
	const { app, context } = await getContext();
	const { renderTree } = await app.parser.parse(markdown, context);
	return app.parser.getHtml(renderTree, context);
};

describe("Inline HTML in an article", () => {
	test("a tag Gramax has markup of its own for becomes that markup", async () => {
		expect(await save("<b>жирный</b>")).toEqual("**жирный**");
		expect(await save("<em>курсив</em>")).toEqual("*курсив*");
		expect(await save("<s>зачёркнутый</s>")).toEqual("~~зачёркнутый~~");
		expect(await save("<code>код</code>")).toEqual("`код`");
	});

	test("a tag it has no markup for is kept as written, not escaped into text", async () => {
		expect(await save("<u>подчёркнутый</u>")).toEqual("<u>подчёркнутый</u>");
		expect(await save("текст <u>подчёркнутый</u> дальше")).toEqual("текст <u>подчёркнутый</u> дальше");
		expect(await save("<sub>нижний</sub>")).toEqual("<sub>нижний</sub>");
	});

	test("a link keeps the address it was written with", async () => {
		expect(await save('<a href="https://gram.ax">ссылка</a>')).toEqual("[ссылка](https://gram.ax)");
		expect(await save('<a href="./article.md">внутренняя</a>')).toEqual("[внутренняя](./article.md)");
		expect(await save('текст <a href="https://gram.ax">ссылка</a> дальше')).toEqual(
			"текст [ссылка](https://gram.ax) дальше",
		);
	});

	test("an anchor without an address keeps its id in the saved article and in the built page", async () => {
		const heading = '##### Команда <a id="команда"></a><a id="команда-сценария"></a>';

		expect(await save(heading)).toEqual(heading);

		const html = await toHtml(heading);
		expect(html).toContain('<a id="команда"');
		expect(html).toContain('<a id="команда-сценария"');
	});

	test("a break standing on its own leaves the article readable", async () => {
		// It carries nothing a Gramax article can hold -- an empty line is not a node -- so it goes.
		// What matters is that the article around it still opens.
		expect(await save("абзац\n\n<br>\n\nещё абзац")).toEqual("абзац\n\nещё абзац");
		expect(await save("текст<br>ещё")).toEqual("текст\\\nещё");
	});
});
