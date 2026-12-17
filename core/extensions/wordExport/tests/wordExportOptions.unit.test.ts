import type DocumentTree from "@ext/wordExport/DocumentTree/DocumentTree";
import { MainWordExport, plainWordExport, type WordExportOptions } from "@ext/wordExport/WordExport";
import { Packer } from "docx";
import JSZip from "jszip";

const p = (value: string) => ({ type: "p", attrs: {}, content: [{ type: "text", text: value }] });

const node = (name: string, number: string, level: number, text: string, children: DocumentTree[] = []) =>
	({
		name,
		number,
		level,
		content: { type: "doc", content: text ? [p(text)] : [] },
		children,
		parserContext: undefined,
		resourceManager: undefined,
		linkResourceManager: undefined,
		language: undefined,
	}) as unknown as DocumentTree;

const section = () => node("Section", "", 0, "intro", [node("First", "1.", 1, "one"), node("Second", "2.", 1, "two")]);

const exportDocument = async (tree: DocumentTree, options: Partial<WordExportOptions>) => {
	const wordExport = new MainWordExport({ ...plainWordExport, ...options }, new Map(), undefined, [], undefined);
	const zip = await JSZip.loadAsync(await Packer.toBuffer(await wordExport.getDocument(tree)));
	return { document: await zip.file("word/document.xml").async("string") };
};

const texts = (document: string) => [...document.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]);

describe("DOCX export follows the export dialog", () => {
	test("a plain export has no numbers", async () => {
		const { document } = await exportDocument(section(), {});
		expect(texts(document)).toEqual(["Section", "intro", "First", "one", "Second", "two"]);
	});

	test("numbering prefixes article titles with their number", async () => {
		const { document } = await exportDocument(section(), { titleNumber: true });
		expect(texts(document)).toEqual(expect.arrayContaining(["1. First", "2. Second"]));
	});

	test("an article exported without its title keeps only the content", async () => {
		const { document } = await exportDocument(node("Article", "", 0, "body"), { articleTitle: false });
		expect(texts(document)).toEqual(["body"]);
	});

	test("an empty article without its title still has the section Word needs to open the file", async () => {
		const { document } = await exportDocument(node("Article", "", 0, ""), { articleTitle: false });
		expect(texts(document)).toEqual([]);
		expect(document).toContain("<w:sectPr>");
	});
});
