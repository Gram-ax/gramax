import type DocumentTree from "@ext/wordExport/DocumentTree/DocumentTree";
import { MainWordExport, plainWordExport } from "@ext/wordExport/WordExport";
import { Packer } from "docx";
import JSZip from "jszip";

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
	const wordExport = new MainWordExport(plainWordExport, new Map(), undefined, [], undefined);
	const buffer = await Packer.toBuffer(await wordExport.getDocument(tree));
	const zip = await JSZip.loadAsync(buffer);
	return {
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
});
