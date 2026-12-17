import { DependencySet } from "@core/ContentCache/Dependency";
import DiagramType from "@core/components/Diagram/DiagramType";
import type { Article, Content } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { XxHash } from "@core/Hash/Hasher";
import Parser from "@ext/markdown/core/Parser/Parser";
import getComponents from "@ext/markdown/core/render/components/getComponents/getComponents";
import Renderer from "@ext/markdown/core/render/components/Renderer";
import DiagramData from "@ext/markdown/elements/diagrams/component/DiagramData";
import { diagramsPdfLayout } from "@ext/markdown/elements/diagrams/pdf/diagrams";
import { pdfDiagramRenderer } from "@ext/markdown/elements/diagrams/pdf/pdfDiagramRenderer";
import { diagramsWordLayout } from "@ext/markdown/elements/diagrams/word/diagrams";
import { WordDiagramRenderer } from "@ext/markdown/elements/diagrams/word/WordDiagramRenderer";
import { galleryWordLayout } from "@ext/markdown/elements/gallery/word/gallery";
import { SearchArticleParser } from "@ext/serach/modulith/parsing/SearchArticleParser";
import type { WordSerializerState } from "@ext/wordExport/WordExportState";
import type { ContentTable } from "pdfmake/interfaces";
import { renderToString } from "react-dom/server";
import saltPrintHandler from "./print/saltPrintHandler";
import saltText from "./saltText";

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { conf: { isReadOnly: true }, language: {} } },
}));

const SOURCE =
	"{+\n  <b>Публикация\n  [X] Тарифы | <mark>Битая ссылка</mark>\n  [<color:gray>Опубликовать</color>] | <&pencil>\n}";

describe("A salt block outside the editor", () => {
	test("is drawn into the server HTML of the page", () => {
		const html = renderToString(<DiagramData content="[Опубликовать]" diagramName={DiagramType.salt} />);
		expect(html).toContain('<span class="salt-button">Опубликовать</span>');
	});

	test("moves a Salt mockup out of an empty gallery in the parsed tree and server HTML", async () => {
		const tree = await new Parser().editParse("<gallery>\n\n  ```salt\n  [Опубликовать]\n  ```\n\n</gallery>");
		expect(tree.content[0].type).toBe("diagrams");
		expect(tree.content[0].attrs.diagramName).toBe(DiagramType.salt);

		const html = renderToString(<>{Renderer(tree, { components: getComponents() })}</>);
		const page = new DOMParser().parseFromString(html, "text/html");
		expect(page.querySelector(".salt-button")?.textContent).toBe("Опубликовать");
		expect(page.querySelector('[data-component="gallery"]')).toBeNull();
	});

	test("the whole article is drawn on the server, and a mockup with broken markup keeps the rest of it", async () => {
		const tree = await new Parser().editParse(
			"До\n\n```salt\n[Опубликовать]\n```\n\n```salt\n<textarea>не закрыт\n```\n\nПосле",
		);
		const html = renderToString(<>{Renderer(tree, { components: getComponents() })}</>);
		expect(html).toContain('<span class="salt-button">Опубликовать</span>');
		const page = new DOMParser().parseFromString(
			`<div id="root">${html}</div><script id="client"></script>`,
			"text/html",
		);
		const blocks = [...page.querySelector("article").children].map((child) => child.tagName.toLowerCase());
		expect(blocks).toEqual(["p", "div", "div", "p"]);
		expect(page.querySelector("textarea").textContent).toBe("не закрыт");
		expect(page.getElementById("client").parentElement).toBe(page.body);
	});

	test("gives search its labels without markup or icons", () => {
		expect(saltText(SOURCE)).toEqual(["Публикация", "Тарифы", "Битая ссылка", "Опубликовать"]);
	});

	test.each([
		["[<b>Битая</b> ссылка]", ["Битая ссылка"]],
		["**Сохр**анить", ["Сохранить"]],
		["<&info> Справка", ["Справка"]],
		["&laquo;Опубликовать&raquo; A&mdash;B", ["«Опубликовать» A—B"]],
		["^Черновик^Черновик^На проверке^", ["Черновик", "Черновик", "На проверке"]],
		["{T\n + Каталог\n ++ Карты\n}", ["Каталог", "Карты"]],
		["[&#9999999;] &#x110000; Текст", ["[\ufffd] \ufffd Текст"]],
		["Битая<br>ссылка", ["Битая", "ссылка"]],
		["<div>Битая</div><div>ссылка</div>", ["Битая", "ссылка"]],
		["<ul><li>Один</li><li>Два</li></ul>", ["Один", "Два"]],
		['<input value="Иван"> <input placeholder="Фамилия">', ["Иван", "Фамилия"]],
		['<input type="checkbox" value="on"> Согласен', ["Согласен"]],
	])("a search text of %j", (source, texts) => {
		expect(saltText(source)).toEqual(texts);
	});

	test.each([
		["a salt block", DiagramType.salt, SOURCE],
		[
			"a PlantUML block of Salt, with no diagram service set",
			DiagramType["plant-uml"],
			`@startsalt\n${SOURCE}\n@endsalt`,
		],
	])("is found by a label in the article search: %s", async (_, diagramName, content) => {
		await XxHash.init();
		const parsedContent = {
			tree: { content: [{ type: "diagrams", attrs: { diagramName, content } }] },
			parsedContext: {
				getResourceManager: () => ({ getContent: jest.fn(), getAbsolutePath: jest.fn() }),
				getLinkManager: () => ({ resources: [] }),
				fragment: new Set<string>(),
			},
		} as unknown as Content;
		const article = {
			logicPath: "article.md",
			ref: { path: { value: "article.md" } },
			props: { properties: [] },
			getTitle: () => "Article",
			getContent: async () => "text",
			diskSignatureOf: () => undefined,
		} as unknown as Article;
		const catalog = {
			name: "catalog",
			props: { language: "none" },
			articleScopes: { names: () => [] },
			customProviders: { fragmentProvider: { getArticle: () => undefined } },
		} as unknown as ReadonlyCatalog;
		const context = new DependencySet();
		const parser = new SearchArticleParser({
			parser: { parse: async () => parsedContent },
			parserContextFactory: {
				fromArticle: async () => ({
					dependOn: context.dependOn.bind(context),
					markIncomplete: context.markIncomplete.bind(context),
					dependencies: () => context.snapshot(),
				}),
				getDiagramRendererServerUrl: async () => undefined,
			},
			resourceParseClient: undefined,
			tablesManager: {} as never,
		} as never);

		const articles = await parser.getSearchArticles(
			"workspace",
			{ getItemRef: jest.fn() } as never,
			catalog,
			[article],
			false,
			false,
		);

		const indexed = JSON.stringify(articles);
		expect(indexed).toContain("Опубликовать");
		expect(indexed).not.toContain("<color:gray>");
	});

	test("goes to the old PDF export as its source in a code block", async () => {
		const table = (await diagramsPdfLayout(
			{ type: "diagrams", attrs: { diagramName: DiagramType.salt, content: "{+\n  [OK]\n}" } },
			{} as never,
		)) as ContentTable;
		const lines = table.table.body.map(([cell]) => (cell as { text: string }).text);
		expect(lines).toEqual(["{+", "  [OK]", "}"]);
	});

	test("goes to DOCX as its source in a code block", async () => {
		const blocks = await diagramsWordLayout({
			tag: { attrs: { diagramName: DiagramType.salt, content: "[OK]" } },
			addOptions: {},
			wordRenderContext: {},
		} as never);
		const { Table } = await import("docx");
		expect(blocks).toHaveLength(1);
		expect(blocks[0]).toBeInstanceOf(Table);
	});

	test("keeps the Salt source inside a gallery in DOCX", async () => {
		const blocks = await galleryWordLayout({
			state: {
				renderBlock: (...[tag, addOptions]: Parameters<WordSerializerState["renderBlock"]>) =>
					diagramsWordLayout({ tag, addOptions, wordRenderContext: {} } as never),
			},
			tag: {
				type: "gallery",
				attrs: {},
				content: [{ type: "diagrams", attrs: { diagramName: DiagramType.salt, content: "[OK]" } }],
			},
			addOptions: {},
			wordRenderContext: {} as never,
		} as never);
		const { Table } = await import("docx");
		expect(blocks).toHaveLength(1);
		expect(blocks[0]).toBeInstanceOf(Table);
	});

	test("a flow of screens goes to DOCX and the old PDF as the diagram service's picture, as before", async () => {
		const flow = ":{{\nsalt\n{+ Диалог }\n}};\n-> Далее;\n:{{\nsalt\n{+ Готово }\n}};";
		const word = jest.spyOn(WordDiagramRenderer, "renderSimpleDiagram").mockResolvedValue([]);
		const pdf = jest
			.spyOn(pdfDiagramRenderer, "renderSimpleDiagram")
			.mockResolvedValue({ base64: "data:image/png;base64,", size: { width: 10, height: 10 } } as never);
		try {
			const tag = { attrs: { diagramName: DiagramType.salt, content: flow } };
			await diagramsWordLayout({
				tag,
				addOptions: {},
				wordRenderContext: {
					parserContext: { getLanguage: () => "ru", getDiagramRendererServerUrl: () => "https://diagrams" },
					resourceManager: {},
				},
			} as never);
			await diagramsPdfLayout({ type: "diagrams", ...tag }, {
				resourceManager: {},
				parserContext: { getDiagramRendererServerUrl: () => "https://diagrams" },
			} as never);
			expect(word).toHaveBeenCalledWith(tag, {}, DiagramType["plant-uml"], {}, "ru", "https://diagrams");
			expect(pdf.mock.calls[0][1]).toBe(DiagramType["plant-uml"]);
		} finally {
			word.mockRestore();
			pdf.mockRestore();
		}
	});

	test("a .puml file that cannot be read leaves DOCX an error paragraph, not a failed export", async () => {
		const blocks = await diagramsWordLayout({
			tag: { attrs: { diagramName: DiagramType["plant-uml"], src: "./missing.puml" } },
			addOptions: {},
			wordRenderContext: {
				parserContext: { getLanguage: () => "ru", getDiagramRendererServerUrl: () => "https://diagrams" },
				resourceManager: { getContent: async () => null },
			},
		} as never);
		expect(blocks).not.toHaveLength(0);
	});
});

describe("Printing a page with a mockup", () => {
	const page = (html: string) => {
		const source = document.createElement("div");
		source.innerHTML = html;
		return source;
	};
	const pendingImage = (source: HTMLElement) => {
		const image = source.querySelector("img");
		Object.defineProperty(image, "complete", { value: false });
		return image;
	};

	afterEach(() => jest.useRealTimers());

	test("waits for a picture inside the mockup before the page is measured", async () => {
		const source = page('<div class="salt"><img src="https://gram.ax/a.png"></div>');
		const image = pendingImage(source);
		let settled = false;
		const ready = saltPrintHandler.waitForReady(source).then(() => {
			settled = true;
		});

		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(settled).toBe(false);
		image.dispatchEvent(new Event("load"));
		await ready;
		expect(settled).toBe(true);
	});

	test("lets the page go when a picture never loads", async () => {
		jest.useFakeTimers({ doNotFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
		const source = page('<div class="salt"><img src="https://gram.ax/a.png"></div>');
		pendingImage(source);
		const ready = saltPrintHandler.waitForReady(source);

		await jest.advanceTimersByTimeAsync(10_000);
		jest.useRealTimers();
		await expect(ready).resolves.toBeUndefined();
	});

	test("does not hold a page without mockup pictures", async () => {
		await expect(saltPrintHandler.waitForReady(page('<img src="https://gram.ax/a.png">'))).resolves.toBeUndefined();
	});
});
