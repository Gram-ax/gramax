import getApplication from "@app/node/app";
import type { Article } from "@core/FileStructue/Article/Article";
import UiLanguage from "@ext/localization/core/model/Language";
import t from "@ext/localization/locale/translate";
import { handleDocumentTree } from "@ext/pdfExport/parseNodesPDF";
import ctx from "@ext/wordExport/tests/ContextMock";
import getItemRef from "@ext/workspace/test/getItemRef";
import type { ContentTable } from "pdfmake/interfaces";

const exportToPdf = async (markdown: string, catalogName: string, articlePath: string) => {
	const app = await getApplication();
	const catalog = await app.wm.current().getCatalog(catalogName, ctx);
	const article = catalog.findItemByItemRef(getItemRef(catalog, articlePath)) as Article;
	const parserContext = await app.parserContextFactory.fromArticle(article, catalog, UiLanguage.ru);
	const { renderTree, parsedContext } = await app.parser.parse(markdown, parserContext);

	return handleDocumentTree(
		{
			name: article.getTitle(),
			level: 0,
			number: "",
			content: renderTree,
			children: [],
			parserContext,
			resourceManager: parsedContext.getResourceManager(),
			linkResourceManager: parsedContext.getLinkManager(),
			language: UiLanguage.ru,
		},
		new Map(),
		catalog,
		[],
	);
};

const printedTexts = (node: unknown, isText = false): string[] => {
	if (typeof node === "string") return isText ? [node] : [];
	if (Array.isArray(node)) return node.flatMap((child) => printedTexts(child, isText));
	if (!node || typeof node !== "object") return [];
	return Object.entries(node).flatMap(([key, value]) => printedTexts(value, key === "text"));
};

describe("Legacy PDF export", () => {
	test("exports a Kanban view as the list of its articles", async () => {
		const pdf = await exportToPdf(
			'<view defs="hierarchy=none" display="Kanban"/>',
			"RefsCatalog",
			"path/_index.md",
		);

		expect(printedTexts(pdf)).not.toContain(t("pdf.component-parsing-failed"));
		expect(pdf).toContainEqual(
			expect.objectContaining({
				stack: [expect.objectContaining({ ul: [expect.objectContaining({ text: "Refs article title" })] })],
			}),
		);
	});

	test("draws a drawio diagram", async () => {
		const pdf = await exportToPdf("[drawio:./export.svg]", "ExportCatalog", "category/_index.md");

		expect(printedTexts(pdf)).not.toContain(t("pdf.component-parsing-failed"));
		expect(pdf).toContainEqual(
			expect.objectContaining({
				stack: expect.arrayContaining([
					expect.objectContaining({ image: expect.stringMatching(/^data:image\/png;base64,/) }),
				]),
			}),
		);
	});

	test("prints a code block line by line", async () => {
		const pdf = await exportToPdf("```\nБлок кода\nв несколько строк\n```", "ExportCatalog", "category/_index.md");

		expect(printedTexts(pdf)).toEqual(["export", "Блок кода", "в несколько строк"]);
	});

	test("prints a table and makes its header cells bold", async () => {
		const pdf = await exportToPdf(
			'<table header="both"><tr><td>Группа</td><td>Элемент</td></tr><tr><td>Inline</td><td>Код</td></tr></table>',
			"ExportCatalog",
			"category/_index.md",
		);

		const table = pdf.find((node): node is ContentTable => typeof node === "object" && "table" in node);
		const cells = table?.table.body.map((row) =>
			row.map((cell) => ({ text: printedTexts(cell).join(""), bold: (cell as { bold: boolean }).bold })),
		);

		expect(cells).toEqual([
			[
				{ text: "Группа", bold: true },
				{ text: "Элемент", bold: true },
			],
			[
				{ text: "Inline", bold: true },
				{ text: "Код", bold: false },
			],
		]);
	});

	test("prints inline components written in the short syntax", async () => {
		const pdf = await exportToPdf("Нажмите [kbd:Ctrl+Z] или [cmd:Отменить]", "ExportCatalog", "category/_index.md");

		expect(printedTexts(pdf)).toEqual(["export", "Нажмите ", "Ctrl+Z", " или ", "Отменить"]);
	});
});
