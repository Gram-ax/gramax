import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import { formatTable } from "@ext/markdown/core/edit/logic/Prosemirror/to_markdown";
import type { JSONContent } from "@tiptap/core";
import data from "./data.json";

describe("Преобразоывние простых таблиц", () => {
	test("Пустая таблица", () => {
		const str = `||||
|---|---|---|
||||
||||`;

		const parsedStr = `|  |  |  |
|---|---|---|
|  |  |  |
|  |  |  |`;

		const testParseStr = formatTable(str, "");
		expect(testParseStr).toEqual(parsedStr);
	});

	test("Ячейки не дополняются пробелами до ширины столбца", () => {
		const str = `|Заголовок 1||Заголовок 3|
|---|---|---|
|ячейка 1|ячейка 2|ячейка 3|
|ячейка 4|ячейка 5|ячейка 6|`;

		const parsedStr = `| Заголовок 1 |  | Заголовок 3 |
|---|---|---|
| ячейка 1 | ячейка 2 | ячейка 3 |
| ячейка 4 | ячейка 5 | ячейка 6 |`;

		const testParseStr = formatTable(str, "");
		expect(testParseStr).toEqual(parsedStr);
	});

	test("Маркеры выравнивания разделительной строки сохраняются", () => {
		const str = `|Заголовок 1|Заголовок 2|Заголовок 3|
|:---|:---:|---:|
|ячейка 1|ячейка 2|ячейка 3|`;

		const parsedStr = `| Заголовок 1 | Заголовок 2 | Заголовок 3 |
|:---|:---:|---:|
| ячейка 1 | ячейка 2 | ячейка 3 |`;

		const testParseStr = formatTable(str, "");
		expect(testParseStr).toEqual(parsedStr);
	});

	test("Таблица с '\\|'", () => {
		const str = `|Заголовок 1||Заголовок 3|
|---|---|---|
|ячейка 1 \\| |ячейка 2 \\|\\|\\||ячейка 3|
|ячейка 4|ячейка 5 \\\\|ячейка 6|`;

		const parsedStr = `| Заголовок 1 |  | Заголовок 3 |
|---|---|---|
| ячейка 1 \\| | ячейка 2 \\|\\|\\| | ячейка 3 |
| ячейка 4 | ячейка 5 \\\\ | ячейка 6 |`;

		const testParseStr = formatTable(str, "");
		expect(testParseStr).toEqual(parsedStr);
	});

	test("Таблица в списке", () => {
		const delim = "  ";
		const str = `|Заголовок 1||Заголовок 3|
${delim}|---|---|---|
${delim}|ячейка 1 \\| |ячейка 2 \\|\\|\\||ячейка 3|
${delim}|ячейка 4|ячейка 5 \\\\|ячейка 6|`;

		const parsedStr = `| Заголовок 1 |  | Заголовок 3 |
${delim}|---|---|---|
${delim}| ячейка 1 \\| | ячейка 2 \\|\\|\\| | ячейка 3 |
${delim}| ячейка 4 | ячейка 5 \\\\ | ячейка 6 |`;

		const testParseStr = formatTable(str, delim);
		expect(testParseStr).toEqual(parsedStr);
	});
});

describe("Экранирование символа '|' в простых таблицах", () => {
	test("Простая таблица", async () => {
		const editTree: JSONContent = data.table.simpleTable;

		const testParseMarkdown = await new MarkdownFormatter().render(editTree);
		const parsedMarkdown = `| Заголовок 1 |  |\n|---|---|\n| ячейка 1-1 \\|\\| ячейка 1-2 | ячейка 2 |`;
		expect(testParseMarkdown).toEqual(parsedMarkdown);
	});

	test("Нет ложного срабатывания в сложной таблице", async () => {
		const editTree: JSONContent = data.table.complexTable;

		const testParseMarkdown = await new MarkdownFormatter().render(editTree);
		const parsedMarkdown = `{% table header="row" %}\n\n---\n\n*  {% colspan=2 %}\n\n   Заголовок 1\n\n---\n\n*  ячейка 1-1 || ячейка 1-2\n\n*  ячейка 2\n\n{% /table %}\n`;
		expect(testParseMarkdown).toEqual(parsedMarkdown);
	});
});

describe("Экранирование символа `$`", () => {
	test("Парсинг формулы", async () => {
		const editTree: JSONContent = {
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [
						{
							type: "inlineMd_component",
							attrs: {
								text: "$a$",
								tag: [
									{
										// biome-ignore lint/style/useNamingConvention: markdoc AST node type discriminator
										$$mdtype: "Tag",
										name: "Formula",
									},
								],
							},
						},
					],
				},
			],
		};

		const testParseMarkdown = await new MarkdownFormatter().render(editTree);
		const parsedMarkdown = "$a$";
		expect(testParseMarkdown).toEqual(parsedMarkdown);
	});

	test("Парсинг текста с символом `$`", async () => {
		const editTree: JSONContent = {
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [
						{
							type: "text",
							text: "$a$",
						},
					],
				},
			],
		};

		const testParseMarkdown = await new MarkdownFormatter().render(editTree);
		const parsedMarkdown = "\\$a\\$";
		expect(testParseMarkdown).toEqual(parsedMarkdown);
	});
});
describe("Парсинг ссылок с различными символами", () => {
	test(`Парсинг ссылки с символом "$" внутри`, async () => {
		const editTree: JSONContent = {
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [
						{
							type: "text",
							marks: [
								{
									type: "link",
									attrs: {
										href: "http://example.com/asdasd$",
										hash: "",
										newHref: null,
										resourcePath: "",
									},
								},
							],
							text: "http://example.com/asdasd$",
						},
					],
				},
			],
		};

		const testParseMarkdown = await new MarkdownFormatter().render(editTree);
		const parsedMarkdown = "[http://example.com/asdasd\\$](http://example.com/asdasd$)";
		expect(testParseMarkdown).toEqual(parsedMarkdown);
	});

	test(`Парсинг простой ссылки`, async () => {
		const editTree: JSONContent = {
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [
						{
							type: "text",
							marks: [
								{
									type: "link",
									attrs: {
										href: "http://example.com",
										hash: "",
										newHref: null,
										resourcePath: "",
									},
								},
							],
							text: "http://example.com",
						},
					],
				},
			],
		};

		const testParseMarkdown = await new MarkdownFormatter().render(editTree);
		const parsedMarkdown = "<http://example.com>";
		expect(testParseMarkdown).toEqual(parsedMarkdown);
	});

	test(`Парсинг ссылки с различными символами`, async () => {
		const editTree: JSONContent = {
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [
						{
							type: "text",
							marks: [
								{
									type: "link",
									attrs: {
										href: "https://regex101.com/*~[]_$%7B%3C",
										hash: "",
										newHref: null,
										resourcePath: "",
									},
								},
							],
							text: "https://regex101.com/*~[]_$%7B%3C",
						},
					],
				},
			],
		};

		const testParseMarkdown = await new MarkdownFormatter().render(editTree);
		const parsedMarkdown = "[https://regex101.com/\\*\\~\\[\\]\\_\\$%7B%3C](https://regex101.com/*~[]_$%7B%3C)";
		expect(testParseMarkdown).toEqual(parsedMarkdown);
	});
});

describe("Экранирование символа `_` внутри слова", () => {
	const paragraph = (text: string): JSONContent => ({
		type: "doc",
		content: [{ type: "paragraph", content: [{ type: "text", text }] }],
	});

	test("Подчёркивание внутри кириллического слова не экранируется", async () => {
		const testParseMarkdown = await new MarkdownFormatter().render(paragraph("сло_во"));
		expect(testParseMarkdown).toEqual("сло_во");
	});

	test("Несколько подчёркиваний в кириллическом слове не экранируются", async () => {
		const testParseMarkdown = await new MarkdownFormatter().render(paragraph("два_три_четыре"));
		expect(testParseMarkdown).toEqual("два_три_четыре");
	});

	test("Подчёркивание внутри латинского слова по-прежнему не экранируется", async () => {
		const testParseMarkdown = await new MarkdownFormatter().render(paragraph("foo_bar"));
		expect(testParseMarkdown).toEqual("foo_bar");
	});

	test("Ведущее подчёркивание по-прежнему экранируется", async () => {
		const testParseMarkdown = await new MarkdownFormatter().render(paragraph("_слово"));
		expect(testParseMarkdown).toEqual("\\_слово");
	});
});

describe("Экранирование маркеров нумерованного списка в начале абзаца", () => {
	const paragraph = (text: string): JSONContent => ({
		type: "doc",
		content: [{ type: "paragraph", content: [{ type: "text", text }] }],
	});

	test(`Абзац, начинающийся с "1)", экранируется чтобы не стать списком`, async () => {
		const testParseMarkdown = await new MarkdownFormatter().render(paragraph("1) hello"));
		expect(testParseMarkdown).toEqual("1\\) hello");
	});

	test(`Абзац, начинающийся с "1.", по-прежнему экранируется`, async () => {
		const testParseMarkdown = await new MarkdownFormatter().render(paragraph("1. hello"));
		expect(testParseMarkdown).toEqual("1\\. hello");
	});
});

describe("Жирный, который заканчивается внутри ссылки", () => {
	test("Жирный открывается заново внутри ссылки, ссылка остаётся одной", async () => {
		const link = {
			type: "link",
			attrs: { href: "https://example.com", resourcePath: "", hash: "", isFile: false },
		};
		const editTree: JSONContent = {
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [
						{ type: "text", marks: [{ type: "strong" }], text: "a " },
						{ type: "text", marks: [link, { type: "strong" }], text: "b" },
						{ type: "text", marks: [link], text: " c" },
					],
				},
			],
		};

		const testParseMarkdown = await new MarkdownFormatter().render(editTree);
		expect(testParseMarkdown).toEqual("**a** [**b** c](https://example.com)");
	});
});

describe("Буквальная стрелка в редакторе", () => {
	test("Стрелка и дефисы, которые не стали типографикой, пишутся экранированными", async () => {
		const editTree: JSONContent = {
			type: "doc",
			content: [{ type: "paragraph", content: [{ type: "text", text: "a -> b -- c --> d --- e" }] }],
		};

		const testParseMarkdown = await new MarkdownFormatter().render(editTree);
		expect(testParseMarkdown).toEqual("a \\-> b \\-- c -\\-> d --- e");
	});
});
