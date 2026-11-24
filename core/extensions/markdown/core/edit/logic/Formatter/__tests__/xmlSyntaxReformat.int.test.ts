import getApp from "@app/node/app";
import Context from "@app/test/TestContext";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import TestContext from "@ext/markdown/core/Parser/ParserContext/TestContext";
import getItemRef from "@ext/workspace/test/getItemRef";

/**
 * A catalog whose `syntax` prop is XML — the same prop `catalog/setSyntax` reads when it
 * re-writes every article of a catalog through the formatter.
 */
class XmlSyntaxContext extends TestContext {
	getProp(propName: string) {
		return propName === "syntax" ? Syntax.xml : super.getProp(propName);
	}
}

const getXmlSyntaxTestData = async () => {
	const app = await getApp();
	const catalog = await app.wm.current().getCatalog("MarkdownCatalog", new Context());
	const itemRef = getItemRef(catalog, "category/emptyArticle.md");
	const fp = app.wm.current().getFileProvider();
	const context = new XmlSyntaxContext(itemRef, catalog, fp, app.parser, app.formatter);
	return { parser: app.parser, context };
};

/** Parse markdown, then write it back out the way a catalog on XML syntax stores it. */
const reformatAsXml = async (markdown: string) => {
	const { parser, context } = await getXmlSyntaxTestData();
	const { editTree } = await parser.parse(markdown, context);
	return new MarkdownFormatter().render(editTree, context);
};

describe("Legacy note re-written on XML syntax", () => {
	test("type and title become attributes of the note tag", async () => {
		const legacy = [":::quote Цитата", "", "Текст заметки", "", ":::"].join("\n");

		expect(await reformatAsXml(legacy)).toEqual(
			['<note type="quote" title="Цитата">', "  Текст заметки", "</note>"].join("\n"),
		);
	});

	test("collapsed flag survives the rewrite", async () => {
		const legacy = [":::danger:true Предупреждение", "", "Текст заметки", "", ":::"].join("\n");

		expect(await reformatAsXml(legacy)).toEqual(
			['<note type="danger" title="Предупреждение" collapsed="true">', "  Текст заметки", "</note>"].join("\n"),
		);
	});

	test("nested note is written inside the outer one, default type dropped", async () => {
		const legacy = [
			":::info Внешняя заметка",
			"",
			"Внешний текст",
			"",
			":::note Вложенная заметка",
			"",
			"Текст внутренней заметки",
			"",
			":::",
			"",
			"Ещё текст внешней заметки",
			"",
			":::",
		].join("\n");

		expect(await reformatAsXml(legacy)).toEqual(
			[
				'<note type="info" title="Внешняя заметка">',
				"  Внешний текст",
				"",
				'  <note title="Вложенная заметка">',
				"    Текст внутренней заметки",
				"  </note>",
				"",
				"  Ещё текст внешней заметки",
				"</note>",
			].join("\n"),
		);
	});

	test("a legacy note migrates once and then stays put", async () => {
		const legacy = [":::quote Цитата", "", "Текст заметки", "", ":::"].join("\n");

		const migrated = await reformatAsXml(legacy);
		expect(await reformatAsXml(migrated)).toEqual(migrated);
	});
});
