import dedentContainers from "@ext/markdown/core/Parser/MdParser/dedentContainers";

const md = (...lines: string[]) => lines.join("\n");

describe("Container body loses its structural indentation", () => {
	test("the body of a container comes back to the column of its tags", () => {
		expect(dedentContainers(md('<note type="info">', "  Текст примечания.", "</note>"))).toEqual(
			md('<note type="info">', "Текст примечания.", "</note>"),
		);
	});

	test("every level of nesting is unwrapped in turn", () => {
		expect(
			dedentContainers(md("<tabs>", '  <tab name="Вкладка">', "    Текст вкладки.", "  </tab>", "</tabs>")),
		).toEqual(md("<tabs>", '<tab name="Вкладка">', "Текст вкладки.", "</tab>", "</tabs>"));
	});

	test("indentation inside the body keeps its relative depth", () => {
		expect(
			dedentContainers(md('<note type="info">', "  - Первый пункт", "    - Вложенный пункт", "</note>")),
		).toEqual(md('<note type="info">', "- Первый пункт", "  - Вложенный пункт", "</note>"));
	});

	test("a container inside a list item keeps the indentation of that item", () => {
		expect(
			dedentContainers(md("- Пункт списка", "", '  <note type="lab">', "    Текст примечания.", "  </note>")),
		).toEqual(md("- Пункт списка", "", '  <note type="lab">', "  Текст примечания.", "  </note>"));
	});

	test("a container written flush inside a list item is left where it is", () => {
		const article = md("-  Пункт списка", "", '   <note type="lab">', "", "   Текст примечания.", "", "   </note>");
		expect(dedentContainers(article)).toEqual(article);
	});

	test("a closing tag followed by the properties of its block still closes the block", () => {
		expect(
			dedentContainers(
				md(
					"<tabs>",
					'  <tab name="Первая">',
					"    Текст первой вкладки.",
					'  </tab> <property id="Статус" value="Готово" /> <property id="Флаг" />',
					'  <tab name="Вторая">',
					"    Текст второй вкладки.",
					"  </tab>",
					"</tabs>",
				),
			),
		).toEqual(
			md(
				"<tabs>",
				'<tab name="Первая">',
				"Текст первой вкладки.",
				'</tab> <property id="Статус" value="Готово" /> <property id="Флаг" />',
				'<tab name="Вторая">',
				"Текст второй вкладки.",
				"</tab>",
				"</tabs>",
			),
		);
	});

	test("a note with properties on its closing line loses the indentation of its body", () => {
		expect(
			dedentContainers(
				md('<note type="info">', "  Текст примечания.", '</note> <property id="Статус" value="Готово" />'),
			),
		).toEqual(md('<note type="info">', "Текст примечания.", '</note> <property id="Статус" value="Готово" />'));
	});

	test("content that is already flush stays as it is", () => {
		const flat = md('<note type="info">', "", "Текст примечания.", "", "</note>");
		expect(dedentContainers(flat)).toEqual(flat);
	});

	test("a blank line inside the body carries no spaces", () => {
		expect(dedentContainers(md('<note type="info">', "  Первый.", "  ", "  Второй.", "</note>"))).toEqual(
			md('<note type="info">', "Первый.", "", "Второй.", "</note>"),
		);
	});

	test("line count is preserved so token positions still point at the source", () => {
		const source = md("<tabs>", '  <tab name="A">', "    Текст.", "  </tab>", "</tabs>", "", "Хвост.");
		expect(dedentContainers(source).split("\n")).toHaveLength(source.split("\n").length);
	});
});

describe("Markup inside foreign content is left alone", () => {
	test("a container shown inside a fenced code block opens nothing", () => {
		const article = md(
			"Пример разметки:",
			"",
			"```markdown",
			'<note type="info">',
			"  Текст примечания.",
			"</note>",
			"```",
			"",
			"Текст после примера.",
		);
		expect(dedentContainers(article)).toEqual(article);
	});

	test("a fenced code block inside a container keeps its own indentation", () => {
		expect(
			dedentContainers(
				md('<tab name="A">', "  ```ts", "  const value = 42;", "    const nested = 1;", "  ```", "</tab>"),
			),
		).toEqual(md('<tab name="A">', "```ts", "const value = 42;", "  const nested = 1;", "```", "</tab>"));
	});

	test("the body of an html component is copied through untouched", () => {
		const article = md("<html>", "  <body>", "    <div>Текст</div>", "  </body>", "</html>");
		expect(dedentContainers(article)).toEqual(article);
	});

	test("a self-closing tag opens no container", () => {
		const article = md('<icon code="sparkles" />', "  Текст с отступом.");
		expect(dedentContainers(article)).toEqual(article);
	});

	test("an unclosed tag leaves the rest of the article untouched", () => {
		const article = md("<tabs>", "  Текст вкладки.");
		expect(dedentContainers(article)).toEqual(article);
	});
});

describe("Indentation that is content is not structure", () => {
	test("a line ending of `\\r\\n` reads like a line ending of `\\n`", () => {
		const lines = ["<tabs>", '  <tab name="A">', "    Текст вкладки.", "  </tab>", "</tabs>"];
		expect(dedentContainers(lines.join("\r\n")).replace(/\r/g, "")).toEqual(dedentContainers(lines.join("\n")));
	});

	test("the body loses the indentation of its least indented line", () => {
		expect(dedentContainers(md("<note>", "      Первая.", "", "  Вторая.", "</note>"))).toEqual(
			md("<note>", "    Первая.", "", "Вторая.", "</note>"),
		);
	});

	test("a tag inside an indented code block opens no container", () => {
		const article = md("Абзац.", "", "    <note>", "      payload", "    </note>", "", "Конец.");
		expect(dedentContainers(article)).toEqual(article);
	});

	test("an indented XML example inside a nested list item stays code", () => {
		const article = md("- Parent", "  - Child", "", "        <table>", "          <tr/>", "        </table>");
		expect(dedentContainers(article)).toEqual(article);
	});

	test("a fence starting after a list marker keeps its XML example unchanged", () => {
		const article = md("- Parent", "  - ```xml", "    <table>", "      <tr/>", "    </table>", "    ```");
		expect(dedentContainers(article)).toEqual(article);
	});

	test("a table after the list ends can still be an indented code example", () => {
		const article = md("- Parent", "  - Child", "", "Paragraph.", "", "    <table>", "      <tr/>", "    </table>");
		expect(dedentContainers(article)).toEqual(article);
	});

	test.each(["2026. A continuation of the paragraph.", "- - -"])(
		"%s does not give a code example the indentation of a list",
		(line) => {
			const article = md("Paragraph.", line, "", "    <table>", "      <tr/>", "    </table>");
			expect(dedentContainers(article)).toEqual(article);
		},
	);

	test("the body of a pre tag is copied through untouched", () => {
		const article = md("<pre>", "  keep", "    deeper", "</pre>");
		expect(dedentContainers(article)).toEqual(article);
	});

	test("a pre tag inside a container loses the indentation of that container and no more", () => {
		expect(dedentContainers(md("<note>", "  <pre>", "    keep", "      deeper", "  </pre>", "</note>"))).toEqual(
			md("<note>", "<pre>", "  keep", "    deeper", "</pre>", "</note>"),
		);
	});

	test("an article without a single tag line is returned as it came", () => {
		const article = md("Абзац с <u>разметкой</u> посреди строки.", "", "  - Список", "    с продолжением.");
		expect(dedentContainers(article)).toEqual(article);
	});
});
