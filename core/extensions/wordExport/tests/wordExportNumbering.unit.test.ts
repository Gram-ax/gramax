import type DocumentTree from "@ext/wordExport/DocumentTree/DocumentTree";
import { ExportType } from "@ext/wordExport/ExportType";
import { MainWordExport } from "@ext/wordExport/WordExport";
import { Packer } from "docx";
import * as fs from "fs";
import JSZip from "jszip";

// GX_LISTS_DOCX=<path> writes the assembled document for a person to open in Word.
const LISTS_DOCX = process.env.GX_LISTS_DOCX;

// The render tree keeps plain text as a string (EditTreeToRenderTree), not as a text node.
const p = (value: string) => ({ type: "p", attrs: {}, content: [value] });
const item = (value: string, ...blocks: object[]) => ({ type: "listItem", content: [p(value), ...blocks] });
const ordered = (start: number, depth: number, ...items: object[]) => ({
	type: "orderedList",
	attrs: { start, depth },
	content: items,
});

const article = (name: string, number: string, blocks: object[], children: DocumentTree[] = []): DocumentTree =>
	({
		name,
		number,
		level: 1,
		content: { type: "doc", children: blocks },
		children,
		parserContext: undefined,
		resourceManager: undefined,
		linkResourceManager: undefined,
		language: undefined,
	}) as unknown as DocumentTree;

const exportDocument = async (tree: DocumentTree) => {
	const wordExport = new MainWordExport(ExportType.withoutTableOfContents, new Map(), undefined, []);
	const buffer = await Packer.toBuffer(await wordExport.getDocument(tree));
	const zip = await JSZip.loadAsync(buffer);
	return {
		buffer,
		numbering: await zip.file("word/numbering.xml").async("string"),
		document: await zip.file("word/document.xml").async("string"),
	};
};

describe("DOCX export declares numbering for every list start it meets", () => {
	test("lists of two articles get their start references and numeric ids", async () => {
		const tree = article(
			"A",
			"1",
			[ordered(7, 0, item("a"), item("b"))],
			[
				article("B", "1.1", [
					ordered(1, 0, item("c", ordered(3, 1, item("d"), item("e"))), item("f")),
					ordered(1, 0, item("g")),
				]),
			],
		);
		const { numbering, document } = await exportDocument(tree);
		expect(numbering).toContain('<w:start w:val="7"/>');
		expect(numbering).toContain('<w:start w:val="3"/>');
		expect(document).not.toContain("{orderedList");
		expect(document.match(/<w:numId w:val="\d+"\/>/g).length).toBeGreaterThanOrEqual(7);
	});

	test("an export without lists declares only the base numbering", async () => {
		const { numbering } = await exportDocument(article("A", "1", [p("no lists")]));
		expect(numbering.match(/<w:abstractNum /g)).toHaveLength(5);
	});

	test("the sample document for a person carries lists from the criteria", async () => {
		const tree = article("Списки с номером", "1", [
			p("Список с 7:"),
			ordered(7, 0, item("Первый"), item("Второй")),
			p("Вложенный с 3 под двумя пунктами (ожидаем c., d., затем снова c.):"),
			ordered(
				1,
				0,
				item("Шаг", ordered(3, 1, item("Деталь"), item("Деталь"))),
				item("Шаг", ordered(3, 1, item("Деталь"))),
			),
			p("Два списка с 7 -- каждый с 7:"),
			ordered(7, 0, item("Один")),
			p("между"),
			ordered(7, 0, item("Другой")),
			p("Вложенный с 0 (ожидаем 0, 1); верхний с 0 покажет 1 (ограничение docx 8.5):"),
			ordered(0, 0, item("Ноль", ordered(0, 1, item("Ноль"), item("Один")))),
		]);
		const { buffer, numbering, document } = await exportDocument(tree);
		expect(numbering).toContain('<w:start w:val="7"/>');
		for (const text of ["Первый", "Деталь", "ожидаем c., d."]) expect(document).toContain(text);
		if (LISTS_DOCX) await fs.promises.writeFile(LISTS_DOCX, buffer);
	});
});
