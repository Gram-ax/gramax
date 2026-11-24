import getApplication from "@app/node/app";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import t from "@ext/localization/locale/translate";
import { getParserTestData } from "@ext/markdown/core/Parser/test/getParserTestData";
import type { Tag } from "@ext/markdown/core/render/logic/Markdoc";
import { getPdfExportedKeys } from "@ext/pdfExport/layouts";
import { getExportedKeys } from "@ext/wordExport/layouts";
import MarkdownElementsFilter from "@ext/wordExport/MarkdownElementsFilter";
import ctx from "@ext/wordExport/tests/ContextMock";
import getItemRef from "@ext/workspace/test/getItemRef";
import type { JSONContent } from "@tiptap/core";

jest.mock("@app/resolveModule/env", () => {
	const actual = jest.requireActual("@app/resolveModule/env");
	return { ...actual, getExecutingEnvironment: jest.fn(actual.getExecutingEnvironment) };
});

const { getExecutingEnvironment: getActualEnvironment } = jest.requireActual("@app/resolveModule/env");
const getExecutingEnvironment = jest.requireMock("@app/resolveModule/env").getExecutingEnvironment as jest.Mock;

afterEach(() => getExecutingEnvironment.mockImplementation(getActualEnvironment));

const setupTestEnvironment = async () => {
	const app = await getApplication();
	const wm = app.wm;
	const catalog = await wm.current().getContextlessCatalog("ExportCatalog");
	const path = "category/_index.md";
	const item = catalog.findItemByItemRef(getItemRef(catalog, path));

	return { app, catalog, item, ctx };
};

const parseExportFixture = async () => {
	const app = await getApplication();
	const catalog = await app.wm.current().getContextlessCatalog("ExportCatalog");

	return Promise.all(
		["category/_index.md", "category/article/_index.md"].map(async (path) => {
			const article = catalog.findItemByItemRef(getItemRef(catalog, path)) as Article;
			await parseContent(article, catalog, ctx, app.parser, app.parserContextFactory);
			return article.parsedContent.read((p) => p.renderTree as Tag);
		}),
	);
};

const nodeTypes = (node: Tag | JSONContent): string[] => {
	const children: unknown[] = ("children" in node ? node.children : node.content) ?? [];
	return children.flatMap((child) =>
		child && typeof child === "object"
			? ["name" in child ? (child as Tag).name : (child as JSONContent).type, ...nodeTypes(child)]
			: [],
	);
};

describe("Маркдаун фильтер правильно", () => {
	test("находит неподдерживаемые элементы с ключами", async () => {
		const { app, catalog, item, ctx } = await setupTestEnvironment();
		const article = item as Article;

		await parseContent(article, catalog, ctx, app.parser, app.parserContextFactory);

		const markdownElementsFilter = new MarkdownElementsFilter(getExportedKeys());

		const unsupportedElements = await article.parsedContent.read((p) =>
			markdownElementsFilter.getUnsupportedElements(p.renderTree as Tag),
		);

		expect(unsupportedElements.get("html")).toEqual(1);
		expect(unsupportedElements.get("openapi")).toEqual(1);
		expect(unsupportedElements.get(t("diagram.error.mermaid-export-next-error"))).toEqual(1);
		expect(unsupportedElements.size).toEqual(3);
	});

	test("находит неподдерживаемые элементы без ключей", async () => {
		const { app, catalog, item, ctx } = await setupTestEnvironment();
		const article = item as Article;

		await parseContent(article, catalog, ctx, app.parser, app.parserContextFactory);

		const markdownElementsFilter = new MarkdownElementsFilter(undefined);
		const supportedElements = await article.parsedContent.read((p) =>
			markdownElementsFilter.getUnsupportedElements(p.renderTree as Tag),
		);

		expect(supportedElements.size).toEqual(18);
	});

	test("предупреждает, что доска выгрузится в Word списком", async () => {
		const { parser, parseContext } = await getParserTestData();
		const content = await parser.parse('<view defs="hierarchy=none" display="Kanban"/>', parseContext);

		const unsupportedElements = new MarkdownElementsFilter(getExportedKeys()).getUnsupportedElements(
			content.renderTree as Tag,
		);

		expect(unsupportedElements).toEqual(new Map([[t("pdf.kanban-view-export-error"), 1]]));
	});
});

describe("MarkdownElementsFilter in the CLI", () => {
	test.each([
		["docx", getExportedKeys],
		["legacy-pdf", getPdfExportedKeys],
	])("warns that %s gets the Mermaid source instead of the diagram", async (_format, getKeys) => {
		const { parser, parseContext } = await getParserTestData();
		const content = await parser.parse("```mermaid\ngraph TD; A-->B\n```", parseContext);
		getExecutingEnvironment.mockReturnValue("cli");

		const unsupportedElements = new MarkdownElementsFilter(getKeys()).getUnsupportedElements(
			content.renderTree as Tag,
		);

		expect(unsupportedElements).toEqual(new Map([[t("diagram.error.mermaid-export-next-error"), 1]]));
	});
});

describe("MarkdownElementsFilter on md components", () => {
	test.each([
		["docx", getExportedKeys, new Map()],
		["legacy-pdf", getPdfExportedKeys, new Map([["Formula", 1]])],
	])("judges an inline formula by what %s can print", async (_format, getKeys, unsupported) => {
		const { parser, parseContext } = await getParserTestData();
		const content = await parser.parse("Энергия: $E = mc^2$.", parseContext);

		const unsupportedElements = new MarkdownElementsFilter(getKeys()).getUnsupportedElements(
			content.renderTree as Tag,
		);

		expect(unsupportedElements).toEqual(unsupported);
	});
});

describe("Export handlers", () => {
	test.each([
		["docx", getExportedKeys, ["html", "openapi"]],
		["legacy-pdf", getPdfExportedKeys, ["html", "icon", "openapi"]],
	])(
		"%s has a handler for every node of the export fixture but the ones it reports",
		async (_format, getKeys, unsupported) => {
			const keys = getKeys();
			const renderTrees = await parseExportFixture();

			const unhandled = new Set(renderTrees.flatMap(nodeTypes).filter((type) => !keys.has(type)));
			const reported = renderTrees.flatMap((tree) => [
				...new MarkdownElementsFilter(keys).getUnsupportedElements(tree).keys(),
			]);

			expect([...unhandled].sort()).toEqual(unsupported);
			expect(reported).toEqual(expect.arrayContaining(unsupported));
		},
	);
});
