import getApp from "@app/node/app";
import Context from "@app/test/TestContext";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import TestContext from "@ext/markdown/core/Parser/ParserContext/TestContext";
import getItemRef from "@ext/workspace/test/getItemRef";

/**
 * The standard format of a catalog on XML syntax, as specified in
 * board/epic/parsing-md/formatting/formatting-requirements.
 *
 * Every case is a normative pair "input -> standard output": the formatter applied to the
 * input must produce the output, and applied to that output must reproduce it byte for byte.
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
const format = async (markdown: string) => {
	const { parser, context } = await getXmlSyntaxTestData();
	const { tree } = await parser.parse(markdown, context);
	return new MarkdownFormatter().render(tree, context);
};

const md = (...lines: string[]) => lines.join("\n");

/** Assert the standard output of `input`, then assert the formatter is idempotent on it. */
const expectStandard = async (input: string, standard: string) => {
	expect(await format(input)).toEqual(standard);
	expect(await format(standard)).toEqual(standard);
};

describe("Invariants hold for every standard output", () => {
	const article = md(
		"# Заголовок",
		"",
		'<note type="info" title="Примечание">',
		"  Текст примечания.",
		"",
		"  - Первый пункт",
		"  - Второй пункт",
		"</note>",
		"",
		"| Элемент | Значение |",
		"|:---|---:|",
		"| Ссылка | Да |",
	);

	test("re-formatting an article already in the standard format changes nothing", async () => {
		expect(await format(article)).toEqual(article);
	});

	test("no line ends with whitespace", async () => {
		const out = await format(article);
		expect(out.split("\n").filter((line) => /[ \t]+$/.test(line))).toEqual([]);
	});

	test("output neither starts nor ends with a blank line", async () => {
		const out = await format(article);
		expect(out).toEqual(out.trim());
	});

	test("blank lines carry no indentation", async () => {
		const out = await format(md('<note type="info">', "  Первый абзац.", "", "  Второй абзац.", "</note>"));
		expect(out.split("\n").filter((line) => line.trim() === "" && line !== "")).toEqual([]);
	});

	test("an empty line of an indented container is blank, not a line of spaces", async () => {
		const out = await format(md("<note>", "", "", "</note>"));
		expect(out.split("\n").filter((line) => line.trim() === "" && line !== "")).toEqual([]);
	});
});

describe("Container components", () => {
	test("no blank line follows the opening tag or precedes the closing tag", async () => {
		await expectStandard(
			md('<note type="info" title="Как использовать статью">', "", "Текст примечания.", "", "</note>"),
			md('<note type="info" title="Как использовать статью">', "  Текст примечания.", "</note>"),
		);
	});

	test("one blank line separates blocks of the body", async () => {
		await expectStandard(
			md('<note type="info">', "", "Первый абзац.", "", "", "- Первый пункт", "- Второй пункт", "", "</note>"),
			md('<note type="info">', "  Первый абзац.", "", "  - Первый пункт", "  - Второй пункт", "</note>"),
		);
	});

	test("a nested container is a block of the body like any other", async () => {
		await expectStandard(
			md(
				'<note type="info" title="Внешняя заметка">',
				"",
				"Внешний текст.",
				"",
				'<note title="Вложенная заметка">',
				"",
				"Текст внутренней заметки.",
				"",
				"</note>",
				"",
				"Ещё текст внешней заметки.",
				"",
				"</note>",
			),
			md(
				'<note type="info" title="Внешняя заметка">',
				"  Внешний текст.",
				"",
				'  <note title="Вложенная заметка">',
				"    Текст внутренней заметки.",
				"  </note>",
				"",
				"  Ещё текст внешней заметки.",
				"</note>",
			),
		);
	});

	test("structural children of one container are neither separated by blank lines nor glued together", async () => {
		await expectStandard(
			md(
				"<tabs>",
				"",
				'<tab name="Первый вариант">',
				"",
				"Текст первой вкладки.",
				"",
				"</tab>",
				"",
				'<tab name="Второй вариант">',
				"",
				"Текст второй вкладки.",
				"",
				"</tab>",
				"",
				"</tabs>",
			),
			md(
				"<tabs>",
				'  <tab name="Первый вариант">',
				"    Текст первой вкладки.",
				"  </tab>",
				'  <tab name="Второй вариант">',
				"    Текст второй вкладки.",
				"  </tab>",
				"</tabs>",
			),
		);
	});
});

describe("Containers of quizzes and templates", () => {
	test("a question is a container whose answers follow each other like tabs", async () => {
		await expectStandard(
			md(
				'<question id="q1" type="one">',
				"",
				"Вопрос?",
				"",
				'<questionAnswer answerId="a1" correct="true">',
				"",
				"Да",
				"",
				"</questionAnswer>",
				"",
				'<questionAnswer answerId="a2">',
				"",
				"Нет",
				"",
				"</questionAnswer>",
				"",
				"</question>",
			),
			md(
				'<question id="q1" type="one">',
				"  Вопрос?",
				"",
				'  <questionAnswer answerId="a1" correct="true">',
				"    Да",
				"  </questionAnswer>",
				'  <questionAnswer answerId="a2">',
				"    Нет",
				"  </questionAnswer>",
				"</question>",
			),
		);
	});

	test("a date period keeps range", async () => {
		const doc = md(
			'<question id="q1" type="date" required="true" range="true">',
			"  Даты командировки",
			"",
			'  <questionAnswer answerId="d">',
			"  </questionAnswer>",
			"</question>",
		);
		await expectStandard(doc, doc);
	});

	test("keeps showIf on a question and an answer", async () => {
		const doc = md(
			'<question id="office" type="select" showIf="msk,kzn">',
			"  Офис",
			"",
			'  <questionAnswer answerId="o1" showIf="msk">',
			"    Москва, Тверская 1",
			"  </questionAnswer>",
			'  <questionAnswer answerId="o2" showIf="kzn">',
			"    Казань, Баумана 10",
			"  </questionAnswer>",
			"</question>",
		);
		await expectStandard(doc, doc);
	});

	test("select, date and user questions keep type and multiple", async () => {
		const doc = md(
			'<question id="q1" type="select" required="true" multiple="true">',
			"  Направления",
			"",
			'  <questionAnswer answerId="a1" correct="true">',
			"    Кредитование",
			"  </questionAnswer>",
			'  <questionAnswer answerId="a2">',
			"    Комплаенс",
			"  </questionAnswer>",
			"</question>",
			"",
			'<question id="q2" type="date">',
			"  Дата визита",
			"",
			'  <questionAnswer answerId="d">',
			"  </questionAnswer>",
			"</question>",
			"",
			'<question id="q3" type="user" multiple="true">',
			"  Участники",
			"",
			'  <questionAnswer answerId="u">',
			"  </questionAnswer>",
			"</question>",
		);
		await expectStandard(doc, doc);
	});

	test("number and slider questions keep their settings and correct answer", async () => {
		const doc = md(
			'<question id="age" type="number" required="true" min="18" max="99" step="1" unit="лет">',
			"  Сколько вам лет?",
			"",
			'  <questionAnswer answerId="age-value">',
			"  </questionAnswer>",
			"</question>",
			"",
			'<question id="probation" type="number" unit="дней" correct="90" tolerance="0">',
			"  Сколько дней длится испытательный срок?",
			"",
			'  <questionAnswer answerId="p">',
			"  </questionAnswer>",
			"</question>",
			"",
			'<question id="hours" type="slider" min="1" max="20" step="0.5" unit="ч" correct="10" tolerance="2">',
			"  Сколько часов в неделю?",
			"",
			'  <questionAnswer answerId="h">',
			"  </questionAnswer>",
			"</question>",
		);
		await expectStandard(doc, doc);
	});

	test("scale, rating, ranking and matrix keep their settings and correct answers", async () => {
		const doc = md(
			'<question id="nps" type="scale" min="0" max="10" correct="10" minLabel="Точно нет" maxLabel="Точно да">',
			"  Порекомендуете курс?",
			"",
			'  <questionAnswer answerId="nps-value">',
			"  </questionAnswer>",
			"</question>",
			"",
			'<question id="mentor" type="rating" max="7">',
			"  Оцените наставника",
			"",
			'  <questionAnswer answerId="mentor-value">',
			"  </questionAnswer>",
			"</question>",
			"",
			'<question id="topics" type="ranking">',
			"  Расставьте темы",
			"",
			'  <questionAnswer answerId="credit" correctPosition="2">',
			"    Кредитование",
			"  </questionAnswer>",
			'  <questionAnswer answerId="compliance" correctPosition="1">',
			"    Комплаенс",
			"  </questionAnswer>",
			"</question>",
			"",
			'<question id="statements" type="matrix" required="true">',
			"  Оцените утверждения",
			"",
			'  <questionColumn columnId="no">',
			"    Не согласен",
			"  </questionColumn>",
			'  <questionColumn columnId="yes">',
			"    Согласен",
			"  </questionColumn>",
			'  <questionAnswer answerId="row-1" correct="yes">',
			"    Материал понятен",
			"  </questionAnswer>",
			'  <questionAnswer answerId="row-2">',
			"    Примеры полезны",
			"  </questionAnswer>",
			"</question>",
		);
		await expectStandard(doc, doc);
	});

	test("behaviour settings of every type are kept", async () => {
		const doc = md(
			'<question id="age" type="number" min="18" max="99" unit="лет" placeholder="Например, 30">',
			"  Возраст",
			"",
			'  <questionAnswer answerId="age-value">',
			"  </questionAnswer>",
			"</question>",
			"",
			'<question id="hours" type="slider" min="1" max="20" initial="5">',
			"  Часы",
			"",
			'  <questionAnswer answerId="hours-value">',
			"  </questionAnswer>",
			"</question>",
			"",
			'<question id="nps" type="scale" min="0" max="10" minLabel="Нет" maxLabel="Да" preset="nps">',
			"  NPS",
			"",
			'  <questionAnswer answerId="nps-value">',
			"  </questionAnswer>",
			"</question>",
			"",
			'<question id="mentor" type="rating" max="10" step="0.5" correct="7" correctMax="9" minLabel="Плохо" icon="heart">',
			"  Наставник",
			"",
			'  <questionAnswer answerId="mentor-value">',
			"  </questionAnswer>",
			"</question>",
			"",
			'<question id="topics" type="ranking" rankCount="2" minRanked="1" shuffle="true">',
			"  Темы",
			"",
			'  <questionAnswer answerId="credit" correctPosition="1">',
			"    Кредитование",
			"  </questionAnswer>",
			'  <questionAnswer answerId="retail">',
			"    Розница",
			"  </questionAnswer>",
			"</question>",
			"",
			'<question id="grid" type="matrix" multiple="true" shuffle="true" notApplicable="true" minPerRow="1" maxPerRow="2">',
			"  Утверждения",
			"",
			'  <questionColumn columnId="a">',
			"    А",
			"  </questionColumn>",
			'  <questionColumn columnId="b">',
			"    Б",
			"  </questionColumn>",
			'  <questionAnswer answerId="row" correct="a,b">',
			"    Строка",
			"  </questionAnswer>",
			"</question>",
			"",
			'<question id="index" type="text" pinned="true">',
			"  Индекс",
			"",
			'  <questionAnswer answerId="zip" label="Индекс" placeholder="123456" pattern="\\\\d&#123;6&#125;" minLength="6" maxLength="6">',
			"  </questionAnswer>",
			"</question>",
		);
		await expectStandard(doc, doc.replace(' minRanked="1"', ""));
		const { parser, context } = await getXmlSyntaxTestData();
		const { parsedContext } = await parser.parse(doc, context);
		expect(parsedContext.questions.get("index").answers.zip.pattern).toBe("\\d{6}");
	});

	test("a ranking with correctOrder takes the correct places from the order of options", async () => {
		const doc = md(
			'<question id="steps" type="ranking" rankCount="2" correctOrder="true">',
			"  Шаги",
			"",
			'  <questionAnswer answerId="stop">',
			"    Остановить",
			"  </questionAnswer>",
			'  <questionAnswer answerId="notify">',
			"    Сообщить",
			"  </questionAnswer>",
			'  <questionAnswer answerId="ask">',
			"    Запросить",
			"  </questionAnswer>",
			"</question>",
		);
		await expectStandard(doc, doc);
		const { parser, context } = await getXmlSyntaxTestData();
		const { parsedContext } = await parser.parse(doc, context);
		const answers = parsedContext.questions.get("steps").answers;
		expect([answers.stop.correctPosition, answers.notify.correctPosition, answers.ask.correctPosition]).toEqual([
			1,
			2,
			undefined,
		]);
	});

	test("text fields keep label, width, format and required", async () => {
		const doc = md(
			'<question id="contacts" type="text" required="true">',
			"  Контактные данные",
			"",
			'  <questionAnswer answerId="last-name" label="Фамилия" width="1/2">',
			"  </questionAnswer>",
			'  <questionAnswer answerId="email" label="Email" width="1/2" format="email" required="false">',
			"  </questionAnswer>",
			'  <questionAnswer answerId="flat" label="Кв." width="1/4" required="false">',
			"  </questionAnswer>",
			"</question>",
		);
		await expectStandard(doc, doc);
	});

	test("block-property and block-field are containers like any other", async () => {
		await expectStandard(
			md('<block-property bind="x">', "", "Текст", "", "- пункт", "", "</block-property>"),
			md('<block-property bind="x">', "  Текст", "", "  - пункт", "</block-property>"),
		);
		await expectStandard(
			md('<block-field bind="name" placeholder="Имя">', "", "Значение", "", "</block-field>"),
			md('<block-field bind="name" placeholder="Имя">', "  Значение", "</block-field>"),
		);
	});
});

describe("A tab bound to a catalog property", () => {
	const standard = md(
		"<tabs>",
		'  <tab name="Первый вариант">',
		"    Текст первой вкладки.",
		'  </tab> <property id="assignee" value="Richard Roe" />',
		'  <tab name="Второй вариант">',
		"    Текст второй вкладки.",
		"  </tab>",
		"</tabs>",
	);

	test("the property follows the closing tag of its tab, right under the content of the tab", async () => {
		await expectStandard(
			md(
				"<tabs>",
				"",
				'<tab name="Первый вариант">',
				"",
				"Текст первой вкладки.",
				"",
				'</tab> <property id="assignee" value="Richard Roe"/>',
				"",
				'<tab name="Второй вариант">',
				"",
				"Текст второй вкладки.",
				"",
				"</tab>",
				"",
				"</tabs>",
			),
			standard,
		);
	});

	test("the property line ends a table or a quote the tab closes with", async () => {
		const input = md(
			"<tabs>",
			'  <tab name="Первый вариант">',
			"    | А | Б |",
			"    |---|---|",
			"    | 1 | 2 |",
			'  </tab> <property id="assignee" value="Richard Roe" />',
			'  <tab name="Второй вариант">',
			"    > Цитата.",
			'  </tab> <property id="assignee" value="John Doe" />',
			"</tabs>",
		);
		const once = await format(input);
		expect(once).toContain('    | 1 | 2 |\n  </tab> <property id="assignee" value="Richard Roe" />');
		expect(await format(once)).toEqual(once);
	});

	test("a tab bound to a property inside another one keeps its text as text", async () => {
		const nested = md(
			"<tabs>",
			'  <tab name="Внешняя">',
			"    <tabs>",
			'      <tab name="Внутренняя">',
			"        Глубокий текст.",
			'      </tab> <property id="assignee" value="John Doe" />',
			"    </tabs>",
			'  </tab> <property id="assignee" value="Richard Roe" />',
			"</tabs>",
		);
		await expectStandard(nested, nested);
	});

	test("the tab read back from the standard form carries its property", async () => {
		const { parser, context } = await getXmlSyntaxTestData();
		const { tree } = await parser.parse(standard, context);
		expect(tree.content[0].content[0].attrs.property).toEqual([{ id: "assignee", value: ["Richard Roe"] }]);
	});
});

describe("Nested content indentation", () => {
	test("every level of nesting adds two spaces", async () => {
		await expectStandard(
			md(
				'<note type="info">',
				"",
				"<tabs>",
				"",
				'<tab name="Вкладка">',
				"",
				"Текст вкладки.",
				"",
				"</tab>",
				"",
				"</tabs>",
				"",
				"</note>",
			),
			md(
				'<note type="info">',
				"  <tabs>",
				'    <tab name="Вкладка">',
				"      Текст вкладки.",
				"    </tab>",
				"  </tabs>",
				"</note>",
			),
		);
	});

	test("indented content keeps its own block structure instead of turning into a code block", async () => {
		await expectStandard(
			md(
				"<tabs>",
				'  <tab name="Вкладка">',
				"    Абзац вкладки.",
				"",
				"    - Пункт списка",
				"",
				"    ```ts",
				"    const value = 42;",
				"    ```",
				"  </tab>",
				"</tabs>",
			),
			md(
				"<tabs>",
				'  <tab name="Вкладка">',
				"    Абзац вкладки.",
				"",
				"    - Пункт списка",
				"",
				"    ```ts",
				"    const value = 42;",
				"    ```",
				"  </tab>",
				"</tabs>",
			),
		);
	});

	test("a list keeps its relative indentation inside a container", async () => {
		await expectStandard(
			md('<note type="info">', "", "- Первый пункт", "  - Вложенный пункт", "- Второй пункт", "", "</note>"),
			md('<note type="info">', "  - Первый пункт", "    - Вложенный пункт", "  - Второй пункт", "</note>"),
		);
	});
});

describe("Lists", () => {
	test("one space follows the marker and no blank line separates items", async () => {
		await expectStandard(
			md("-  Первый пункт", "", "-  Второй пункт", "", "-  Третий пункт"),
			md("- Первый пункт", "- Второй пункт", "- Третий пункт"),
		);
	});

	test("a nested level is indented to the text column of its parent item", async () => {
		await expectStandard(
			md(
				"- Первый пункт",
				"- Второй пункт",
				"   -  Вложенный пункт",
				"      -  Третий уровень",
				"- Третий пункт",
			),
			md("- Первый пункт", "- Второй пункт", "  - Вложенный пункт", "    - Третий уровень", "- Третий пункт"),
		);
	});

	test("a blank line appears only between paragraphs of one item", async () => {
		await expectStandard(
			md(
				"- Первый пункт",
				"",
				"- Пункт с несколькими абзацами",
				"",
				"  Второй абзац того же пункта.",
				"",
				"- Третий пункт",
			),
			md(
				"- Первый пункт",
				"- Пункт с несколькими абзацами",
				"",
				"  Второй абзац того же пункта.",
				"- Третий пункт",
			),
		);
	});

	test("continuation of a nested item is indented with its own level", async () => {
		await expectStandard(
			md("- Родитель", "   -  Пункт с несколькими абзацами", "", "      Второй абзац вложенного пункта."),
			md("- Родитель", "  - Пункт с несколькими абзацами", "", "    Второй абзац вложенного пункта."),
		);
	});

	test("ordered items are numbered through and continue at the text column", async () => {
		await expectStandard(
			md(
				"1. Первый шаг",
				"",
				"2. Второй шаг",
				"",
				"   1. Вложенный шаг",
				"",
				"   2. Ещё один вложенный шаг",
				"",
				"3. Третий шаг",
			),
			md(
				"1. Первый шаг",
				"2. Второй шаг",
				"   1. Вложенный шаг",
				"   2. Ещё один вложенный шаг",
				"3. Третий шаг",
			),
		);
	});

	test("task items use the same marker as bullet items", async () => {
		await expectStandard(
			md("* [ ] Задача не выполнена", "", "* [x] Задача выполнена"),
			md("- [ ] Задача не выполнена", "- [x] Задача выполнена"),
		);
	});
});

describe("Heading spacing", () => {
	test("exactly one blank line surrounds a heading", async () => {
		await expectStandard(
			md("Текст до.", "", "", "## Заголовок", "", "", "Текст после."),
			md("Текст до.", "", "## Заголовок", "", "Текст после."),
		);
	});

	test("consecutive headings are separated by one blank line whatever their level", async () => {
		await expectStandard(
			md("## Раздел", "", "", "### Подраздел", "", "Текст."),
			md("## Раздел", "", "### Подраздел", "", "Текст."),
		);
	});

	test("a heading on a container boundary gets no blank line of its own", async () => {
		await expectStandard(
			md('<note type="info">', "", "## Заголовок внутри примечания", "", "Текст.", "", "</note>"),
			md('<note type="info">', "  ## Заголовок внутри примечания", "", "  Текст.", "</note>"),
		);
	});
});

describe("Standard Markdown tables", () => {
	test("cells are not padded to the width of the longest value", async () => {
		await expectStandard(
			md(
				"| Элемент | Inline-разметка |",
				"|---|---|",
				"| Ссылка | Да |",
				"| Примечание с длинным именем | Нет |",
			),
			md(
				"| Элемент | Inline-разметка |",
				"|---|---|",
				"| Ссылка | Да |",
				"| Примечание с длинным именем | Нет |",
			),
		);
	});

	test("alignment markers survive the round trip", async () => {
		await expectStandard(
			md("| Элемент | Inline-разметка | Блочный узел |", "|:---|:---:|---:|", "| Ссылка | Да | Нет |"),
			md("| Элемент | Inline-разметка | Блочный узел |", "|:---|:---:|---:|", "| Ссылка | Да | Нет |"),
		);
	});

	test("a table whose body cell carries its own alignment stays extended", async () => {
		await expectStandard(
			md(
				'<table header="row">',
				"  <tr><td>Элемент</td><td>Значение</td></tr>",
				'  <tr><td align="center">Ссылка</td><td>Да</td></tr>',
				"</table>",
			),
			md(
				'<table header="row">',
				"  <tr><td>Элемент</td><td>Значение</td></tr>",
				'  <tr><td align="center">Ссылка</td><td>Да</td></tr>',
				"</table>",
			),
		);
	});

	test("the width of a column is written in its header cell", async () => {
		await expectStandard(
			md(
				'<table header="row"><colgroup><col width="180" /><col /></colgroup>',
				"<tr>",
				"<td>",
				"",
				"Элемент",
				"",
				"</td>",
				"<td>",
				"",
				"Значение",
				"",
				"</td>",
				"</tr>",
				"<tr>",
				"<td>",
				"",
				"Ссылка",
				"",
				"</td>",
				"<td>",
				"",
				"Да",
				"",
				"</td>",
				"</tr>",
				"</table>",
			),
			md("| Элемент {width=180px} | Значение |", "|---|---|", "| Ссылка | Да |"),
		);
	});

	test("a width does not move the table out of Markdown, and reads back off the header", async () => {
		await expectStandard(
			md("| Элемент {width=180px} | Значение {width=220px} |", "|:---|---:|", "| Ссылка | Да |"),
			md("| Элемент {width=180px} | Значение {width=220px} |", "|:---|---:|", "| Ссылка | Да |"),
		);
	});

	test("a fractional column width reads back as a width, not as text of the cell", async () => {
		// A table pasted from Word or Excel carries widths like 140.053: written as they are, they
		// were not read back, and the next save escaped them into the text of the header.
		await expectStandard(
			md(
				'<table header="row"><colgroup><col width="140.053" /><col width="153" /></colgroup>',
				"<tr>",
				"<td>",
				"",
				"**Направление**",
				"",
				"</td>",
				"<td>",
				"",
				"**Бренд**",
				"",
				"</td>",
				"</tr>",
				"<tr>",
				"<td>",
				"",
				"Поиск",
				"",
				"</td>",
				"<td>",
				"",
				"Да",
				"",
				"</td>",
				"</tr>",
				"</table>",
			),
			md("| **Направление** {width=140px} | **Бренд** {width=153px} |", "|---|---|", "| Поиск | Да |"),
		);
	});

	test("a fractional width already escaped into the header is read back as the width", async () => {
		await expectStandard(
			md("| **Дата** \\{width=114.882px} | Показы |", "|---|---|", "| Поиск | 12 |"),
			md("| **Дата** {width=115px} | Показы |", "|---|---|", "| Поиск | 12 |"),
		);
	});

	test("a long inline cell keeps the table in Markdown", async () => {
		const long = "Очень длинное значение ячейки, которое не переносится и не превращает таблицу в XML";
		await expectStandard(
			md("| Элемент | Описание |", "|---|---|", `| Ссылка | ${long} |`),
			md("| Элемент | Описание |", "|---|---|", `| Ссылка | ${long} |`),
		);
	});
});

describe("Gramax extended tables", () => {
	test("a row of inline cells is written as one line", async () => {
		await expectStandard(
			md(
				'<table header="both">',
				"<tr>",
				"<td>",
				"",
				"Группа",
				"",
				"</td>",
				"<td>",
				"",
				"Элемент",
				"",
				"</td>",
				"</tr>",
				"<tr>",
				"<td>",
				"",
				"Inline",
				"",
				"</td>",
				"<td>",
				"",
				"Код",
				"",
				"</td>",
				"</tr>",
				"</table>",
			),
			md(
				'<table header="both">',
				"  <tr><td>Группа</td><td>Элемент</td></tr>",
				"  <tr><td>Inline</td><td>Код</td></tr>",
				"</table>",
			),
		);
	});

	test("colgroup shares the line of the opening table tag", async () => {
		await expectStandard(
			md(
				'<table header="both">',
				'<colgroup><col width="180"/><col width="220"/><col/></colgroup>',
				"<tr>",
				"<td>",
				"",
				"Группа",
				"",
				"</td>",
				"<td>",
				"",
				"Элемент",
				"",
				"</td>",
				"<td>",
				"",
				"Пример",
				"",
				"</td>",
				"</tr>",
				"</table>",
			),
			md(
				'<table header="both"><colgroup><col width="180" /><col width="220" /><col /></colgroup>',
				"  <tr><td>Группа</td><td>Элемент</td><td>Пример</td></tr>",
				"</table>",
			),
		);
	});

	test("a table without user widths has no colgroup", async () => {
		await expectStandard(
			md(
				'<table header="both">',
				"<tr>",
				"<td>",
				"",
				"A",
				"",
				"</td>",
				"<td>",
				"",
				"B",
				"",
				"</td>",
				"</tr>",
				"<tr>",
				"<td>",
				"",
				"C",
				"",
				"</td>",
				"<td>",
				"",
				"D",
				"",
				"</td>",
				"</tr>",
				"</table>",
			),
			md(
				'<table header="both">',
				"  <tr><td>A</td><td>B</td></tr>",
				"  <tr><td>C</td><td>D</td></tr>",
				"</table>",
			),
		);
	});

	test("a table Markdown can express is written as a Markdown table", async () => {
		await expectStandard(
			md(
				'<table header="row">',
				"<tr>",
				"<td>",
				"",
				"A",
				"",
				"</td>",
				"<td>",
				"",
				"B",
				"",
				"</td>",
				"</tr>",
				"<tr>",
				"<td>",
				"",
				"C",
				"",
				"</td>",
				"<td>",
				"",
				"D",
				"",
				"</td>",
				"</tr>",
				"</table>",
			),
			md("| A | B |", "|---|---|", "| C | D |"),
		);
	});

	test("a row with a block cell is expanded, one cell per line", async () => {
		await expectStandard(
			md(
				'<table header="row">',
				"<tr>",
				"<td>",
				"",
				"ID",
				"",
				"</td>",
				"<td>",
				"",
				"Описание",
				"",
				"</td>",
				"<td>",
				"",
				"Статус",
				"",
				"</td>",
				"</tr>",
				"<tr>",
				"<td>",
				"",
				"42",
				"",
				"</td>",
				"<td>",
				"",
				"Первый абзац описания.",
				"",
				"Второй абзац описания.",
				"",
				"</td>",
				"<td>",
				"",
				"В работе",
				"",
				"</td>",
				"</tr>",
				"</table>",
			),
			md(
				'<table header="row">',
				"  <tr><td>ID</td><td>Описание</td><td>Статус</td></tr>",
				"  <tr>",
				"    <td>42</td>",
				"    <td>",
				"      Первый абзац описания.",
				"",
				"      Второй абзац описания.",
				"    </td>",
				"    <td>В работе</td>",
				"  </tr>",
				"</table>",
			),
		);
	});

	test("a sorted table keeps its order, and the sorted column keeps it extended", async () => {
		await expectStandard(
			md(
				'<table header="row" sortingOrder="1,0">',
				"<tr>",
				'<td sort="asc">',
				"",
				"A",
				"",
				"</td>",
				'<td sort="desc">',
				"",
				"B",
				"",
				"</td>",
				"</tr>",
				"<tr>",
				"<td>",
				"",
				"C",
				"",
				"</td>",
				"<td>",
				"",
				"D",
				"",
				"</td>",
				"</tr>",
				"</table>",
			),
			md(
				'<table header="row" sortingOrder="1,0">',
				'  <tr><td sort="asc">A</td><td sort="desc">B</td></tr>',
				"  <tr><td>C</td><td>D</td></tr>",
				"</table>",
			),
		);
	});

	test("merged cells keep their span attributes on the packed row", async () => {
		await expectStandard(
			md(
				'<table header="row">',
				"<tr>",
				"<td>",
				"",
				"A",
				"",
				"</td>",
				'<td colspan="2">',
				"",
				"B",
				"",
				"</td>",
				"</tr>",
				"<tr>",
				'<td rowspan="2">',
				"",
				"C",
				"",
				"</td>",
				"<td>",
				"",
				"D",
				"",
				"</td>",
				"<td>",
				"",
				"E",
				"",
				"</td>",
				"</tr>",
				"</table>",
			),
			md(
				'<table header="row">',
				'  <tr><td>A</td><td colspan="2">B</td></tr>',
				'  <tr><td rowspan="2">C</td><td>D</td><td>E</td></tr>',
				"</table>",
			),
		);
	});
});

describe("Self-closing tags", () => {
	test("one space precedes the self-closing marker", async () => {
		await expectStandard(
			md('<icon code="sparkles"/>', "", '<video path="https://rutube.ru/video/abc/"/>'),
			md('<icon code="sparkles" />', "", '<video path="https://rutube.ru/video/abc/" />'),
		);
	});

	test("an inline self-closing tag inside text also gets the space", async () => {
		await expectStandard(
			md('Нажмите <cmd text="Сохранить"/> и подтвердите.'),
			md('Нажмите <cmd text="Сохранить" /> и подтвердите.'),
		);
	});
});

describe("Images", () => {
	test("a picture whose only marks are its size stays a Markdown image", async () => {
		await expectStandard(
			'<image src="./y.jpeg" title="Некая подпись" width="700px" height="270px" />',
			'![](./y.jpeg "Некая подпись"){width=700px height=270px}',
		);
	});

	test("the width a picture was dragged to is written next to its size", async () => {
		await expectStandard(
			'<image src="./y.jpeg" scale="476px" width="700px" height="270px" />',
			"![](./y.jpeg){width=700px height=270px scale=476px}",
		);
	});

	test("a crop of the whole picture and the float every picture has are not written", async () => {
		// Both are what happens anyway, and writing them is worse than noise: read back they still
		// count as set, so the picture could never return to the short form.
		await expectStandard(
			'<image src="./y.jpeg" crop="0,0,100,100" width="700px" height="270px" float="center" />',
			"![](./y.jpeg){width=700px height=270px}",
		);
	});

	test("a real crop keeps the tag form, and drops the float it never had", async () => {
		await expectStandard(
			'<image src="./y.jpeg" crop="0,0,50,50" width="700px" height="270px" float="center" />',
			'<image src="./y.jpeg" crop="0,0,50,50" width="700px" height="270px" />',
		);
	});

	test("a real float keeps the tag form, and drops the crop it never had", async () => {
		await expectStandard(
			'<image src="./y.jpeg" crop="0,0,100,100" width="700px" height="270px" float="left" />',
			'<image src="./y.jpeg" width="700px" height="270px" float="left" />',
		);
	});
});

describe("Attributes that say what happens anyway", () => {
	test("an open cut says nothing, a closed one says so", async () => {
		// Written as the boolean it is, `expanded` reached the file as an empty attribute, which read
		// back as closed while the next save dropped it again: the cut flipped on every other save.
		await expectStandard('<cut text="Показать">содержимое</cut>', '<cut text="Показать">содержимое</cut>');
		await expectStandard(
			'<cut text="Показать" expanded="true">содержимое</cut>',
			'<cut text="Показать">содержимое</cut>',
		);
		await expectStandard(
			'<cut text="Показать" expanded="false">содержимое</cut>',
			'<cut text="Показать" expanded="false">содержимое</cut>',
		);
	});

	test("a view names its display, and a view that names none is a list", async () => {
		// The display is the one default still written out. Dropping it is safe only once every
		// Gramax that can open the file reads a missing display as `List`; until then a file
		// without it shows an empty view in the versions already released.
		await expectStandard('<view display="List" />', '<view display="List" />');
		await expectStandard("<view />", '<view display="List" />');
		await expectStandard(
			'<view defs="hierarchy=none" display="Table" />',
			'<view defs="hierarchy=none" display="Table" />',
		);
	});

	test("an openapi spec says it shows schemas only when it does", async () => {
		await expectStandard('<openapi src="./a.yaml" />', '<openapi src="./a.yaml" />');
		await expectStandard(
			'<openapi src="./a.yaml" showSchemas="true" />',
			'<openapi src="./a.yaml" showSchemas="true" />',
		);
		// `flag` is the name the attribute carried before it said what it does.
		await expectStandard('<openapi src="./a.yaml" flag="true" />', '<openapi src="./a.yaml" showSchemas="true" />');
	});
});

describe("Other markup rules", () => {
	test("a fenced code block keeps its info string and fence", async () => {
		await expectStandard(md("```ts", "const value = 42;", "```"), md("```ts", "const value = 42;", "```"));
	});

	test("a fence grows past the longest run of backticks inside it", async () => {
		await expectStandard(
			md("````markdown", "```ts", "const value = 42;", "```", "````"),
			md("````markdown", "```ts", "const value = 42;", "```", "````"),
		);
	});

	test("a hard break inside a paragraph is a backslash", async () => {
		await expectStandard(md("Первая строка\\", "Вторая строка"), md("Первая строка\\", "Вторая строка"));
	});

	test("a thematic break is three dashes", async () => {
		await expectStandard(
			md("Текст до.", "", "***", "", "Текст после."),
			md("Текст до.", "", "---", "", "Текст после."),
		);
	});

	test("a heading is written in ATX form without a closing sequence", async () => {
		await expectStandard(md("## Заголовок ##", "", "Текст."), md("## Заголовок", "", "Текст."));
	});
});

describe("A diagram written in the article", () => {
	const body = md("graph TD;", "  A-->B;");

	test("a bare diagram keeps its fence", async () => {
		await expectStandard(md("```mermaid", body, "```"), md("```mermaid", body, "```"));
	});

	test("a file diagram's title stays a title and is not written as its float", async () => {
		await expectStandard(
			'<mermaid path="./x.mermaid" title="Сейчас" />',
			'<mermaid path="./x.mermaid" title="Сейчас" />',
		);
	});

	test("a file diagram without a size keeps its float", async () => {
		const article = '<mermaid path="./x.mermaid" title="Сейчас" float="left" />';
		await expectStandard(article, article);
	});

	test("a title an earlier save wrote into float is dropped", async () => {
		await expectStandard(
			'<mermaid path="./x.mermaid" title="Сейчас" float="Сейчас" />',
			'<mermaid path="./x.mermaid" title="Сейчас" />',
		);
	});

	test("title, width and float live in the info string", async () => {
		await expectStandard(
			md('```mermaid {title="Схема обмена" scale=476px float=left}', body, "```"),
			md('```mermaid {title="Схема обмена" scale=476px float=left}', body, "```"),
		);
	});

	// The language has to stay the first word of the info string: `mermaid:Схема` is a language
	// GitHub does not know, and the block is drawn as text instead of a diagram.
	test("the title written after a colon moves into the braces", async () => {
		await expectStandard(
			md("```mermaid:Схема обмена", body, "```"),
			md('```mermaid {title="Схема обмена"}', body, "```"),
		);
	});

	test("a body with three backticks inside gets a longer fence", async () => {
		await expectStandard(
			md("````mermaid", "graph TD;", '  A["a ``` b"]-->B;', "````"),
			md("````mermaid", "graph TD;", '  A["a ``` b"]-->B;', "````"),
		);
	});

	test("PlantUML is written the same way", async () => {
		await expectStandard(
			md("```plant-uml {scale=476px}", "@startuml", "A -> B", "@enduml", "```"),
			md("```plant-uml {scale=476px}", "@startuml", "A -> B", "@enduml", "```"),
		);
	});

	test("a diagram that lives in a file stays a tag", async () => {
		await expectStandard(
			'<mermaid path="./x.mermaid" title="Схема" width="780px" height="360px" />',
			'<mermaid path="./x.mermaid" title="Схема" width="780px" height="360px" />',
		);
	});
});

describe("Comments in the source", () => {
	test("a comment on a line of its own survives a save", async () => {
		const article = md("Первый абзац.", "", "<!-- дописать про лимиты -->", "", "Второй абзац.");
		await expectStandard(article, article);
	});

	test("a comment inside a line stays in its place, with the spaces around it", async () => {
		const line = "Цена указана без НДС <!-- уточнить у бухгалтерии --> и меняется раз в квартал.";
		await expectStandard(line, line);
	});

	test("a comment over several lines keeps every line", async () => {
		const article = md("Первый абзац.", "", "<!--", "строка 1", "строка 2", "-->", "", "Второй абзац.");
		await expectStandard(article, article);
	});

	test("a comment with a colon in it is a comment, not text", async () => {
		const article = md("Первый абзац.", "", "<!-- TODO: проверить после релиза -->", "", "Второй абзац.");
		await expectStandard(article, article);
	});

	test("arrows and dashes inside a comment are not typography", async () => {
		const article = md("Текст.", "", "<!-- шаг 1 -> шаг 2 -- готово -->");
		await expectStandard(article, article);
	});

	test("a comment inside a container keeps the container's indentation on every line", async () => {
		const article = md(
			'<note type="info">',
			"  Текст.",
			"",
			"  <!--",
			"  строка 1",
			"  строка 2",
			"  -->",
			"</note>",
		);
		await expectStandard(article, article);
	});

	test("a commented-out block of markup stays inside the comment", async () => {
		const article = md("Текст.", "", "<!--", '<note type="info">', "  Скрыто.", "</note>", "-->");
		await expectStandard(article, article);
	});

	test("a comment line inside a paragraph stands between two paragraphs, as CommonMark reads it", async () => {
		await expectStandard(
			md("Первый абзац.", "<!-- вплотную -->", "Второй абзац."),
			md("Первый абзац.", "", "<!-- вплотную -->", "", "Второй абзац."),
		);
	});

	test("the comment forms of Markdown links are read as comments and written as one", async () => {
		const standard = md("Текст.", "", "<!-- дописать про лимиты -->");
		await expectStandard(md("Текст.", "", "[//]: # (дописать про лимиты)"), standard);
		await expectStandard(md("Текст.", "", "[comment]: <> (дописать про лимиты)"), standard);
		await expectStandard(md("Текст.", "", '[//]: # "дописать про лимиты"'), standard);
	});

	test("a comment can open the article", async () => {
		const article = md("<!-- в начале -->", "", "# Заголовок", "", "Текст.");
		await expectStandard(article, article);
	});

	test("quotes, backslashes and any script survive", async () => {
		const line = 'Текст <!-- "кавычки" \\ и 🙂 --> дальше.';
		await expectStandard(line, line);
	});

	test("an empty comment survives", async () => {
		const article = md("Текст.", "", "<!---->");
		await expectStandard(article, article);
	});

	test("a comment inside code is code", async () => {
		const article = md("```html", "<!-- часть примера -->", "<p>x</p>", "```");
		await expectStandard(article, article);
	});
});
