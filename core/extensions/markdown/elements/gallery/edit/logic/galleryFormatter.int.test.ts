import getApp from "@app/node/app";
import Context from "@app/test/TestContext";
import DiagramType from "@core/components/Diagram/DiagramType";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import ParseError from "@ext/markdown/core/Parser/Error/ParseError";
import TestContext from "@ext/markdown/core/Parser/ParserContext/TestContext";
import getItemRef from "@ext/workspace/test/getItemRef";
import type { JSONContent } from "@tiptap/core";

const contextFor = (syntax: Syntax) =>
	class extends TestContext {
		getProp(propName: string) {
			return propName === "syntax" ? syntax : super.getProp(propName);
		}
	};

const parse = async (markdown: string, syntax = Syntax.xml) => {
	const app = await getApp();
	const catalog = await app.wm.current().getCatalog("MarkdownCatalog", new Context());
	const itemRef = getItemRef(catalog, "category/emptyArticle.md");
	const fp = app.wm.current().getFileProvider();
	const SyntaxContext = contextFor(syntax);
	const context = new SyntaxContext(itemRef, catalog, fp, app.parser, app.formatter);
	const { editTree, renderTree } = await app.parser.parse(markdown, context);
	return {
		editTree,
		format: () => new MarkdownFormatter().render(editTree, context),
		html: () => app.parser.getHtml(renderTree, context, "requestURL.com"),
	};
};

const md = (...lines: string[]) => lines.join("\n");

const gallery = (editTree: JSONContent) => editTree.content.find((node) => node.type === "gallery");

describe("gallery", () => {
	const xml = md(
		'<gallery view="carousel" title="Настройка">',
		'  ![](./a.png "Первый")',
		"",
		"  ![](./b.png)",
		"",
		'  <video path="https://youtu.be/xyz" title="Демо" />',
		"</gallery>",
	);

	test("reads media children and attributes", async () => {
		const { editTree } = await parse(xml);
		const node = gallery(editTree);

		expect(node.attrs).toMatchObject({ view: "carousel", title: "Настройка" });
		expect(node.content.map((child) => child.type)).toEqual(["image", "image", "video"]);
		expect(node.content[0].attrs.title).toBe("Первый");
	});

	test("writes xml syntax back unchanged", async () => {
		const { format } = await parse(xml);
		const written = await format();

		expect(written).toContain('<gallery view="carousel" title="Настройка">');
		expect(await (await parse(written)).format()).toEqual(written);
	});

	test("omits the default mosaic view", async () => {
		const { format } = await parse(md("<gallery>", "  ![](./a.png)", "</gallery>"));

		expect(await format()).toContain("<gallery>");
	});

	test("reads and writes legacy syntax", async () => {
		const legacy = md("[gallery::Шаги]", "", "![](./a.png)", "", "![](./b.png)", "", "[/gallery]");
		const { editTree, format } = await parse(legacy, Syntax.legacy);

		expect(gallery(editTree).content).toHaveLength(2);
		const written = await format();
		expect(written).toContain("[gallery::Шаги]");
		expect(await (await parse(written, Syntax.legacy)).format()).toEqual(written);
	});

	test("keeps a legacy gallery flat, as other legacy containers", async () => {
		const legacy = md("[gallery]", "", "![](./a.png)", "", "![](./b.png)", "", "[/gallery]");
		const { format } = await parse(legacy, Syntax.legacy);

		expect(await format()).toEqual(legacy);
	});

	test("keeps diagrams as gallery items", async () => {
		const { editTree, format } = await parse(
			md(
				"<gallery>",
				'  <drawio path="./a.svg" title="Схема" />',
				"",
				'  <bpmn path="./c.bpmn" />',
				"",
				"  ![](./b.png)",
				"</gallery>",
			),
		);

		expect(gallery(editTree).content.map((child) => child.type)).toEqual(["drawio", "diagrams", "image"]);
		expect(gallery(editTree).content[1].attrs).toMatchObject({ diagramName: DiagramType.bpmn, src: "./c.bpmn" });
		const written = await format();
		expect(written).toContain('<bpmn path="./c.bpmn" />');
		expect(await (await parse(written)).format()).toEqual(written);
	});

	test("reports non-media content as a structure error", async () => {
		await expect(parse(md("<gallery>", "  ![](./a.png)", "", "  Текст", "</gallery>"))).rejects.toThrow(ParseError);
	});

	test("exports items and the caption to html", async () => {
		const { html } = await parse(xml);
		const exported = await html();

		expect(exported).toContain('<div data-component="gallery">');
		expect(exported).toContain("<em>Настройка</em>");
	});

	test("keeps an inline mermaid diagram as a gallery item", async () => {
		const markdown = md(
			"<gallery>",
			"  ```mermaid",
			"  graph TD; A-->B",
			"  ```",
			"",
			"  ![](./a.png)",
			"</gallery>",
		);
		const { editTree, format } = await parse(markdown);

		expect(gallery(editTree).content.map((child) => child.type)).toEqual(["diagrams", "image"]);
		expect(gallery(editTree).content[0].attrs.content).toBe("graph TD; A-->B");
		const written = await format();
		expect(await (await parse(written)).format()).toEqual(written);
	});

	describe.each([Syntax.xml, Syntax.github])("a UI mockup written inside a gallery in %s", (syntax) => {
		test.each([
			["salt", "{ [OK] }"],
			["plantuml", "@startsalt\n{ [OK] }\n@endsalt"],
			["plant-uml", "@startsalt\n{ [OK] }\n@endsalt"],
		])("moves a %s mockup after the gallery, in the editor and on the page", async (language, source) => {
			const fence = [`  \`\`\`${language}`, ...source.split("\n").map((line) => `  ${line}`), "  ```", ""];
			const markdown = md(
				"<gallery>",
				"  ![](./a.png)",
				"",
				...fence,
				"  ![](./b.png)",
				"</gallery>",
				"",
				"После",
			);
			const { editTree, html } = await parse(markdown, syntax);

			expect(editTree.content.map((node) => node.attrs?.diagramName ?? node.type)).toEqual([
				"gallery",
				DiagramType.salt,
				"paragraph",
			]);
			expect(gallery(editTree).content.map((child) => child.type)).toEqual(["image", "image"]);
			const page = new DOMParser().parseFromString(await html(), "text/html");
			expect(page.querySelector('[data-component="gallery"] salt')).toBeNull();
			expect(page.querySelector("salt")).not.toBeNull();
		});

		test("an empty gallery around a mockup is dropped", async () => {
			const markdown = md("<gallery>", "  ```salt", "  [OK]", "  ```", "</gallery>");
			const { editTree } = await parse(markdown, syntax);

			expect(editTree.content.map((node) => node.attrs?.diagramName ?? node.type)).toEqual([DiagramType.salt]);
		});
	});

	test("moves a UI mockup after a legacy gallery", async () => {
		const legacy = md(
			"[gallery]",
			"",
			"![](./a.png)",
			"",
			"```salt",
			"[OK]",
			"```",
			"",
			"![](./b.png)",
			"",
			"[/gallery]",
		);
		const { editTree } = await parse(legacy, Syntax.legacy);

		expect(editTree.content.map((node) => node.attrs?.diagramName ?? node.type)).toEqual([
			"gallery",
			DiagramType.salt,
		]);
		expect(gallery(editTree).content.map((child) => child.type)).toEqual(["image", "image"]);
	});

	test("keeps the gallery width", async () => {
		const { editTree, format } = await parse(md('<gallery scale="480px">', "  ![](./a.png)", "</gallery>"));

		expect(gallery(editTree).attrs.scale).toBe("480px");
		expect(await format()).toContain('<gallery scale="480px">');
	});
});
