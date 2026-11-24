import getApp from "@app/node/app";
import Context from "@app/test/TestContext";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import TestContext from "@ext/markdown/core/Parser/ParserContext/TestContext";
import getItemRef from "@ext/workspace/test/getItemRef";

/**
 * Input that the standard formatter has to carry through unharmed.
 *
 * The cases here are not idiomatic Markdown — they are the awkward corners a real catalog
 * contains anyway: a file saved on Windows, a code block that demonstrates markup, a cell
 * whose text happens to look like a tag. Each one used to lose content or grow on every save.
 */
class XmlSyntaxContext extends TestContext {
	getProp(propName: string) {
		return propName === "syntax" ? Syntax.xml : super.getProp(propName);
	}
}

const parse = async (markdown: string) => {
	const app = await getApp();
	const catalog = await app.wm.current().getCatalog("MarkdownCatalog", new Context());
	const itemRef = getItemRef(catalog, "category/emptyArticle.md");
	const fp = app.wm.current().getFileProvider();
	const context = new XmlSyntaxContext(itemRef, catalog, fp, app.parser, app.formatter);
	return { content: await app.parser.parse(markdown, context), context };
};

const format = async (markdown: string) => {
	const { content, context } = await parse(markdown);
	return new MarkdownFormatter().render(content.editTree, context);
};

type RenderNode = { name?: string; children?: RenderNode[]; content?: RenderNode[] } | string | null;

const nested = (node: RenderNode) =>
	node && typeof node === "object" ? [...(node.children ?? []), ...(node.content ?? [])] : [];

const textOf = (node: RenderNode): string => (typeof node === "string" ? node : nested(node).map(textOf).join(""));

const inlineCodeTheReaderSees = async (markdown: string) => {
	const { content } = await parse(markdown);
	const code: string[] = [];
	const visit = (node: RenderNode) => {
		if (node && typeof node === "object" && node.name === "Code") code.push(textOf(node));
		else nested(node).forEach(visit);
	};
	visit(content.renderTree as RenderNode);
	return code;
};

const md = (...lines: string[]) => lines.join("\n");

const expectStandard = async (input: string, standard: string, formatWith = format) => {
	expect(await formatWith(input)).toEqual(standard);
	expect(await formatWith(standard)).toEqual(standard);
};

describe("Inline markup keeps its meaning after format", () => {
	const url = "https://example.com";

	test.each([
		[
			"A space after bold text inside a fragment link",
			'<fragment-link id="test">**Близкие родственники** </fragment-link>',
			'<fragment-link id="test">**Близкие родственники** </fragment-link>',
		],
		[
			"A space before bold text inside a fragment link",
			'<fragment-link id="test"> **Близкие родственники**</fragment-link>',
			'<fragment-link id="test"> **Близкие родственники**</fragment-link>',
		],
		[
			"A non-breaking space in a fragment link",
			'A <fragment-link id="test">&nbsp;**a**</fragment-link> B',
			'A <fragment-link id="test">\u00a0**a**</fragment-link> B',
		],
		[
			"Literal underscores in two form fields",
			String.raw`Выписка по счету № \_\_\_\_\_, за период \_\_\_\_\_\_\_\_`,
			String.raw`Выписка по счету № \_\_\_\_\_, за период \_\_\_\_\_\_\_\_`,
		],
		[
			"A hard break before a link with its URL as text",
			md("Рекомендовать скачать\\", `[${url}](${url})`),
			md("Рекомендовать скачать\\", `[${url}](${url})`),
		],
		[
			"A soft break before a link with its URL as text",
			md("Рекомендовать скачать", `[${url}](${url})`),
			md("Рекомендовать скачать", `[${url}](${url})`),
		],
		[
			"Bold continues after italic ends",
			String.raw`новый пункт ***Установка ограничений*\.** В пункте две вкладки`,
			"новый пункт ***Установка ограничений*.** В пункте две вкладки",
		],
		[
			"Italic continues after bold ends",
			"новый пункт ***Установка ограничений**.* В пункте две вкладки",
			"новый пункт ***Установка ограничений**.* В пункте две вкладки",
		],
		["Bold starts in italic and continues past it", "*a **b***__c__", "*a **b***__c__"],
		["Italic starts in bold and continues past it", "**a *b***_c_", "**a *b***_c_"],
		["Plain text touches the reopened bold span", "_a **b**_**c**d", "*a **b***__c__&#100;"],
		["A zero-width no-break space touches a bold span", "*a***b**\uFEFFz", "*a*__b__&#65279;z"],
		["A Unicode line separator touches a bold span", "*a***b**\u2028z", "*a*__b__&#8232;z"],
		["A control character touches a bold span", "*a***b**\u0085z", "*a***b**\u0085z"],
	])("%s", async (_, input, expected) => {
		const original = (await parse(input)).content.editTree;
		const written = await format(input);
		expect((await parse(written)).content.editTree).toEqual(original);
		expect(written).toEqual(expected);
		expect(await format(written)).toEqual(written);
	});

	test("Unmatched emphasis markers remain literal", async () => {
		const input =
			"***Последний день**, когда можно купить акции…,** чтобы соблюсти условия **обмена на 2 этапе -** 20 сентября 2024 года***";
		const written = await format(input);
		expect((await parse(written)).content.editTree).toEqual((await parse(input)).content.editTree);
		expect(await format(written)).toEqual(written);
	});

	test.each(["> Quote", "- List"])("An unknown angle tag terminates %s", async (opening) => {
		const { content } = await parse(md(opening, "<x-example/>", "Outside text."));
		const blocks = content.editTree.content;
		expect(blocks).toHaveLength(2);
		expect(blocks[1]).toMatchObject({
			type: "paragraph",
			content: [{ text: "<x-example/>" }, { type: "soft_break" }, { text: "Outside text." }],
		});
	});
});

describe("An empty cell of a legacy table is a cell", () => {
	/**
	 * Without a catalog to say otherwise the legacy `{% table %}` stays legacy, and there a cell is a
	 * list item: the blank line between items separates cells, and the space after the marker is what
	 * makes an empty one a cell at all. Written without either, the table read back as a single cell
	 * with a few stray paragraphs and the article stopped opening.
	 */
	const formatWithoutCatalog = async (markdown: string) => {
		const app = await getApp();
		const catalog = await app.wm.current().getCatalog("MarkdownCatalog", new Context());
		const itemRef = getItemRef(catalog, "category/emptyArticle.md");
		const fp = app.wm.current().getFileProvider();
		const context = new XmlSyntaxContext(itemRef, catalog, fp, app.parser, app.formatter);
		const { editTree } = await app.parser.parse(markdown, context);
		return new MarkdownFormatter().render(editTree);
	};

	test("a table whose cells are mostly empty is written so that it can be read back", async () => {
		const table = md(
			'{% table header="row" %}',
			"",
			"---",
			"",
			"*  Первый",
			"",
			"*  ",
			"",
			"*  ",
			"",
			"{% /table %}",
			"",
		);

		const written = await formatWithoutCatalog(table);
		expect(written).toContain("{% table");
		expect(await formatWithoutCatalog(written)).toEqual(written);
	});
});

describe("A line ending is not content", () => {
	test("A CRLF article is read exactly like the same article with LF", async () => {
		const lines = ["<tabs>", '  <tab name="Первая">', "    Текст вкладки.", "  </tab>", "</tabs>"];
		expect(await format(lines.join("\r\n"))).toEqual(await format(lines.join("\n")));
	});
});
describe("Indentation that belongs to the author survives the container dedent", () => {
	test("The dedent removes the indent of the least indented line, not of the first one", async () => {
		await expectStandard(
			md("<note>", "      Первая.", "", "  Вторая.", "</note>"),
			md("<note>", "  ```", "  Первая.", "  ```", "", "  Вторая.", "</note>"),
		);
	});

	test("An indented code block keeps the indentation of its own content", async () => {
		const input = md("Абзац.", "", "    <note>", "      payload", "    </note>", "", "Конец.");
		expect(await format(input)).toContain("  payload");
	});

	test("<pre> keeps the leading spaces of its content", async () => {
		await expectStandard(md("<pre>", "  keep", "    deeper", "</pre>"), md("```", "  keep", "    deeper", "```"));
	});
});
describe("A code block is content, not markup", () => {
	test("A code block keeps the trailing whitespace of its lines", async () => {
		const input = md("```", "value  ", "next\t", "```");
		expect(await format(input)).toEqual(input);
	});
});
describe("The word undefined is text like any other", () => {
	// A dash anywhere in the article turns on the reading of `->` and `--`; saving reverts them always.
	test.each([
		["Inline code keeps it on save", "Интерфейс передаёт `undefined` туда."],
		["Inline code keeps it when an article with a dash is read", "- Интерфейс передаёт `undefined` туда."],
		[
			"A code block keeps every one of them",
			md("- пункт", "", "```js", "if (a === undefined) return undefined;", "const b = undefined;", "```"),
		],
		["A link keeps it in its text and address", "- [undefined](https://example.com/undefined) и далее"],
	])("%s", async (_, article) => {
		await expectStandard(article, article);
	});
});
describe("A table cell keeps what the author wrote in it", () => {
	test("A pipe inside inline code stays escaped on every save", async () => {
		const once = await format(md("| А | Б |", "|---|---|", "| `a \\| b` | В |"));
		expect(await format(once)).toEqual(once);
		expect(await format(once)).toContain("`a \\| b`");
	});

	test("A closing cell tag inside inline code does not end the cell", async () => {
		const input = md("<table>", "  <tr>", "    <td>`</td>`</td>", "    <td>Б</td>", "  </tr>", "</table>");
		const once = await format(input);
		expect(once).not.toContain("couldn");
		expect(await format(once)).toEqual(once);
	});
});
describe("Markup that is not a table stays out of the table reader", () => {
	test("A cell tag written in prose is left as prose", async () => {
		const input = md("Абзац до.", "", "<td>это не таблица</td>", "", "Абзац после.");
		const once = await format(input);
		expect(await format(once)).toEqual(once);
		expect(once).toContain("это не таблица");
	});
});
describe("A link inside formatting leaves the formatting whole", () => {
	test.each([
		["Bold around a link", "**Жирный [ссылка](https://example.com) жирный**"],
		["Bold that starts with a link", "**[ссылка](https://example.com) жирный**"],
		["Bold that ends with a link", "**жирный [ссылка](https://example.com)**"],
		["Bold around two links", "**Жирный [ссылка](https://example.com) и [вторая](https://example.org) жирный**"],
		["Italic around a link", "*Курсив [ссылка](https://example.com) курсив*"],
		["Strikethrough around a link", "~~Зачёркнутый [ссылка](https://example.com) текст~~"],
		["Bold inside a link", "[**жирная** ссылка](https://example.com)"],
		["A comment on a word of a link", '[a <comment id="c1">b</comment> c](https://example.com)'],
	])("%s is saved as written", async (_, line) => {
		await expectStandard(line, line);
	});
});
describe("A column width belongs to its own column", () => {
	test("A width survives an earlier column that has none", async () => {
		const input = md(
			'<table><colgroup><col /><col width="220" /></colgroup>',
			'  <tr><td colspan="2">широкая</td></tr>',
			"  <tr><td>А</td><td>Б</td></tr>",
			"</table>",
		);
		const once = await format(input);
		expect(once).toContain('<colgroup><col /><col width="220" /></colgroup>');
		expect(await format(once)).toEqual(once);
	});

	test("A width of zero is not a width", async () => {
		const once = await format(md("| А {width=0px} | Б |", "|---|---|", "| 1 | 2 |"));
		expect(once).toContain("{width=0px}");
	});

	test("A width too large to be a number is not a width", async () => {
		const huge = "9".repeat(400);
		const once = await format(md(`| А {width=${huge}px} | Б |`, "|---|---|", "| 1 | 2 |"));
		expect(once).not.toContain("Infinity");
		expect(await format(once)).toEqual(once);
	});
});
describe("Braces after an image hold a size or nothing", () => {
	test("An image inside a table header keeps its own size", async () => {
		// The column reads its width out of the header cell, and used to take the size of the
		// picture standing there for its own.
		const once = await format(md("| ![схема](/a.png){width=180px} | Б |", "|---|---|", "| 1 | 2 |"));
		expect(once).toContain("{width=180px}");
		expect(once).not.toContain("<col");
	});

	test("An image keeps a size that names one dimension", async () => {
		await expectStandard("![схема](/a.png){width=180px}", "![схема](/a.png){width=180px}");
		await expectStandard("![схема](/a.png){height=90px}", "![схема](/a.png){height=90px}");
	});

	test("A word in braces after an image is text", async () => {
		// It used to end the article instead: the reader took the braces for a size, found no
		// `name=value` inside, and threw where it read the value.
		expect(await format("![схема](/a.png) и {примечание}")).toContain("примечание");
	});
});
describe("A link keeps its title", () => {
	test("The title of a Markdown link survives a save", async () => {
		const input = md('[Статья](./articleTest.md "Заголовок") и [сайт](https://gram.ax "Сайт")');
		await expectStandard(input, input);
	});

	test("A title with quotes and backslashes reads back as written", async () => {
		const input = md('[сайт](https://gram.ax "Кавычки \\" и \\\\ слеш")');
		await expectStandard(input, input);
	});

	test("The title of an HTML link moves into the Markdown link", async () => {
		await expectStandard('<a href="https://gram.ax" title="Сайт">сайт</a>', '[сайт](https://gram.ax "Сайт")');
	});
});
describe("A heading with its own id stays as it is", () => {
	test("The space before the id does not grow on every save", async () => {
		await expectStandard("## Заголовок {#custom-id}", "## Заголовок {#custom-id}");
		await expectStandard("## **Жирный** {#bold-id}", "## **Жирный** {#bold-id}");
	});
});
describe("Two lists next to each other stay two lists", () => {
	test("The second list takes the other marker of its kind", async () => {
		await expectStandard(md("* пункт", "+ пункт"), md("- пункт", "", "* пункт"));
		await expectStandard(md("1. раз", "", "1) два"), md("1. раз", "", "1) два"));
	});

	test("A task list next to a plain list is a list of its own", async () => {
		await expectStandard(md("- обычный", "+ [ ] задача"), md("- обычный", "", "* [ ] задача"));
	});
});
describe("An HTML tag quoted in a line of text is text", () => {
	test("`<html>` in the code of a link does not take the article down to the next `</html>`", async () => {
		await expectStandard(
			md(
				"Смотрите [`<html>`](#html).",
				"",
				"```",
				"code -- block",
				"```",
				"",
				"Текст -- дальше.",
				"",
				"<html>",
				"<div>x</div>",
				"</html>",
			),
			md(
				"Смотрите [`<html>`](#html).",
				"",
				"```",
				"code -- block",
				"```",
				"",
				"Текст -- дальше.",
				"",
				"<html>",
				"",
				"<div>x</div>",
				"",
				"</html>",
			),
		);
	});

	test("`[html]` in code does not take the article down to the next `[/html]`", async () => {
		await expectStandard(
			md("Тег `[html]` в тексте.", "", "Текст -- дальше.", "", "[html]", "<div>x</div>", "[/html]"),
			md("Тег `[html]` в тексте.", "", "Текст -- дальше.", "", "<html>", "", "<div>x</div>", "", "</html>"),
		);
	});
});
describe("A formula reads back as a formula", () => {
	test("A display formula over several lines keeps its lines", async () => {
		await expectStandard(md("$$", "E = mc^2", "$$"), md("$$", "E = mc^2", "$$"));
		await expectStandard(
			md("- пункт", "", "  $$", "  a + b \\\\", "  c", "  $$"),
			md("- пункт", "", "  $$", "  a + b \\\\", "  c", "  $$"),
		);
		await expectStandard(
			md("<note>", "  $$", "  \\frac{a}{b}", "  $$", "</note>"),
			md("<note>", "  $$", "  \\frac{a}{b}", "  $$", "</note>"),
		);
	});

	test("A line with an inline formula right under a formula block leaves the block a formula", async () => {
		await expectStandard(
			md("$$", "E = mc^2", "$$", "где $E$ -- энергия"),
			md("$$", "E = mc^2", "$$", "", "где $E$ -- энергия"),
		);
	});

	test("A lone `$$` in prose does not take the article down to the next formula", async () => {
		await expectStandard(
			md("<note>", "  $$", "  без пары", "</note>", "", "$$", "x", "$$"),
			md("<note>", "  \\$\\$", "  без пары", "</note>", "", "$$", "x", "$$"),
		);
	});

	test("A display formula inside a line of text stays in that line", async () => {
		await expectStandard("Текст $$E = mc^2$$ текст", "Текст $$E = mc^2$$ текст");
	});

	test("An article read after a formula was shown is read by the rules of the article reader", async () => {
		// Showing a formula sets up a reader of its own; its rules used to become every reader's rules.
		await format("Текст $E = mc^2$ текст");
		await expectStandard(md("$$", "E = mc^2", "$$"), md("$$", "E = mc^2", "$$"));
	});
});
describe("A picture in a link keeps its link", () => {
	test("The link around a picture alone in its paragraph survives a save", async () => {
		await expectStandard("[![Логотип](./logo.png)](https://gram.ax)", "[![Логотип](./logo.png)](https://gram.ax)");
		await expectStandard(
			'[![Логотип](./logo.png "Подпись"){width=100px height=50px}](./articleTest.md)',
			'[![Логотип](./logo.png "Подпись"){width=100px height=50px}](./articleTest.md)',
		);
	});

	test("A picture in the tag form keeps its link in `href`", async () => {
		const tag = '<image src="./logo.png" alt="Логотип" crop="10,10,50,50" href="https://gram.ax" />';
		await expectStandard(tag, tag);
	});
});
// Its first cell ends with an empty paragraph: three blank lines before `</td>`.
const cellEndingWithEmptyParagraph = md(
	"<table>",
	"  <tr>",
	"    <td>",
	"      А",
	"",
	"",
	"",
	"    </td>",
	"    <td>Б</td>",
	"  </tr>",
	"  <tr><td>1</td><td>2</td></tr>",
	"</table>",
);

describe("An empty paragraph at the end of a container is not written, as at the end of the article", () => {
	// Three blank lines read as an empty paragraph, which came back as two blank lines before the closing tag and
	// read as nothing: the next save changed the file again.
	test("A note that ends with an empty paragraph is written without it", async () => {
		const standard = md('<note type="info">', "  Текст.", "</note>");
		await expectStandard(md('<note type="info">', "", "Текст.", "", "", "", "</note>"), standard);
		await expectStandard(md('<note type="info">', "  Текст.", "", "", "", "</note>"), standard);
		await expectStandard(md('<note type="info">', "  Текст.", "", "", "", "", "", "", "", "</note>"), standard);
		await expectStandard(md("<note>", "  - Пункт", "", "", "", "</note>"), md("<note>", "  - Пункт", "</note>"));
	});

	test("A tab that ends with an empty paragraph is written without it", async () => {
		await expectStandard(
			md("<tabs>", '  <tab name="Вкладка">', "    Текст.", "", "", "", "  </tab>", "</tabs>"),
			md("<tabs>", '  <tab name="Вкладка">', "    Текст.", "  </tab>", "</tabs>"),
		);
	});

	test("A table cell that ends with an empty paragraph leaves its table in Markdown", async () => {
		await expectStandard(cellEndingWithEmptyParagraph, md("| А | Б |", "|---|---|", "| 1 | 2 |"));
	});

	test("A container holding only an empty paragraph is written empty", async () => {
		await expectStandard(md("<note>", "", "", "", "</note>"), md("<note>", "</note>"));
	});
});
describe("A catalog on the Legacy syntax keeps its containers flat", () => {
	// The reader takes indentation off angle tags only: an indented body of a square tag reads back as code.
	class LegacySyntaxContext extends TestContext {
		getProp(propName: string) {
			return propName === "syntax" ? Syntax.legacy : super.getProp(propName);
		}
	}

	const formatLegacy = async (markdown: string) => {
		const app = await getApp();
		const catalog = await app.wm.current().getCatalog("MarkdownCatalog", new Context());
		const itemRef = getItemRef(catalog, "category/emptyArticle.md");
		const fp = app.wm.current().getFileProvider();
		const context = new LegacySyntaxContext(itemRef, catalog, fp, app.parser, app.formatter);
		const { editTree } = await app.parser.parse(markdown, context);
		return new MarkdownFormatter().render(editTree, context);
	};

	test("A picture in the tag form keeps each attribute in its place", async () => {
		for (const tag of [
			'<image src="./logo.png" alt="Логотип" crop="10,10,50,50" />',
			'<image src="./logo.png" alt="Логотип" crop="10,10,50,50" float="left" />',
			'<image src="./logo.png" crop="10,10,50,50" width="100px" height="50px" float="right" href="https://gram.ax" />',
		]) {
			const once = await formatLegacy(tag);
			expect(await formatLegacy(once)).toEqual(once);
		}
		expect(await formatLegacy('<image src="./logo.png" alt="Логотип" crop="10,10,50,50" />')).toEqual(
			"[image:./logo.png:Логотип::10,10,50,50]",
		);
	});

	test("Tabs read back after a save, their text still text", async () => {
		const input = md("{% tabs %}", "", '{% tab name="A" %}', "", "x", "", "{% /tab %}", "", "{% /tabs %}");
		const standard = md("[tabs]", "", "[tab:A]", "", "x", "", "[/tab]", "", "[/tabs]");
		expect(await formatLegacy(input)).toEqual(standard);
		expect(await formatLegacy(standard)).toEqual(standard);
	});

	test("A container that ends with an empty paragraph is written without it", async () => {
		await expectStandard(
			md(":::info", "", "Текст.", "", "", "", ":::"),
			md(":::info", "", "Текст.", "", ":::"),
			formatLegacy,
		);
		await expectStandard(
			md("[tabs]", "", "[tab:A]", "", "x", "", "", "", "[/tab]", "", "[/tabs]"),
			md("[tabs]", "", "[tab:A]", "", "x", "", "[/tab]", "", "[/tabs]"),
			formatLegacy,
		);
	});

	test("A table whose cell ends with an empty paragraph reads back after a save", async () => {
		// The empty paragraph went into `{% table %}` as blank lines that break the list of cells: the article stopped opening.
		await expectStandard(cellEndingWithEmptyParagraph, md("| А | Б |", "|---|---|", "| 1 | 2 |"), formatLegacy);
	});
});

describe("Bold around inline code survives a save", () => {
	test.each([
		[
			"A list item that opens with bold around code",
			"- **Кнопка `SearchAiButton` уже есть** ([SearchInput.tsx:43](https://example.com/SearchInput.tsx#L43)), показывается на портале.",
			["SearchAiButton"],
		],
		[
			"Bold around two code spans",
			"**Слот `vector` в `SearcherManager` объявлен**, но не заполнен.",
			["vector", "SearcherManager"],
		],
		["Bold that starts with code", "**`_updateBothClients` уже раздаёт** статьи.", ["_updateBothClients"]],
		["Bold italic around code", "***Курсив и жирный вокруг `code` вместе***", ["code"]],
		["Italic around code", "*Курсив вокруг `code` и дальше*", ["code"]],
	])("%s is saved as written, and the reader sees the code without asterisks", async (_, line, code) => {
		await expectStandard(line, line);
		expect(await inlineCodeTheReaderSees(await format(line))).toEqual(code);
	});

	test("Inline code in a link inside bold keeps its text", async () => {
		const saved = await format("**Жирный [`код в ссылке`](https://example.com) жирный**");
		expect(await inlineCodeTheReaderSees(saved)).toEqual(["код в ссылке"]);
	});
});

describe("An arrow or a dash written escaped stays literal", () => {
	test.each([
		["An escaped arrow", "- Стрелка \\-> из двух знаков."],
		["An escaped dash", "- Два дефиса \\-- подряд."],
		["Two hyphens inside a word", "- Ключ a\\--b."],
		["A three-sign arrow", "- Стрелка --> из трёх знаков."],
	])("%s is saved as written", async (_, line) => {
		await expectStandard(line, line);
	});

	test("A three-sign arrow written escaped stays literal and loses the needless escape", async () => {
		await expectStandard("- Старая стрелка -\\-> из трёх знаков.", "- Старая стрелка --> из трёх знаков.");
	});

	test("The reader sees the arrow and the dash as typed", async () => {
		const { content } = await parse("- Стрелка \\-> и дефисы \\-- в тексте.");
		expect(JSON.stringify(content.editTree)).toContain("Стрелка -> и дефисы -- в тексте.");
	});

	test("An arrow and a dash read as typography are still written as `->` and `--`", async () => {
		await expectStandard("- a -> b — c", "- a -> b -- c");
	});

	test("A link and code keep arrows and dashes as written", async () => {
		await expectStandard(
			"- [a -- b](https://example.com) и `c -> d`",
			"- [a -- b](https://example.com) и `c -> d`",
		);
	});
});

describe("An autolink inside formatting stays an autolink", () => {
	test.each([
		["Bold around text with an autolink", "**См. <https://example.com> тут**"],
		["Bold around an autolink", "**<https://example.com>**"],
		["Italic around an autolink", "*<https://example.com>*"],
		["An autolink", "<https://example.com>"],
		["Bold around a link whose text differs from its address", "**См. [пример](https://example.com) тут**"],
		["An address in code", "[`https://example.com`](https://example.com)"],
	])("%s is saved as written", async (_, line) => {
		await expectStandard(line, line);
	});
});

describe("Triple backticks inside a line do not hide the text after them", () => {
	const article = md(
		"Форма ```` ```mermaid ```` — как писалось раньше, а стрелка -> ведёт дальше.",
		"",
		"```js",
		"const a = 1;",
		"```",
	);

	test("The reader sees the dash and the arrow after the code", async () => {
		const { content } = await parse(article);
		expect(JSON.stringify(content.editTree)).toContain(" — как писалось раньше, а стрелка → ведёт дальше.");
	});

	test("The article is saved once and then stays as saved", async () => {
		await expectStandard(
			article,
			md(
				"Форма ```` ```mermaid ```` -- как писалось раньше, а стрелка -> ведёт дальше.",
				"",
				"```js",
				"const a = 1;",
				"```",
			),
		);
	});

	test.each([
		["Code that holds triple backticks", "Код ```` ```a -> b -- c``` ```` как есть."],
		["A code block in a list item", md("- пункт", "", "  ```", "  a -> b -- c", "  ```")],
		["A code block in a quote", md("> ```", "> a -> b -- c", "> ```")],
		["A code block that holds a fence line with a language", md("```text", "```mermaid", "a -> b -- c", "```")],
		[
			"A long fence in a list item that holds a short one",
			md("- пункт", "", "  ````md", "  ```", "  a -> b -- c", "  ```", "  ````"),
		],
	])("%s keeps its arrows and dashes", async (_, input) => {
		const { content } = await parse(input);
		expect(JSON.stringify(content.editTree)).toContain("a -> b -- c");
		expect(await format(await format(input))).toEqual(await format(input));
	});
});
