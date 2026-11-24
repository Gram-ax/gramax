import { getWordDocumentStyles } from "@ext/wordExport/options/wordDocumentStyles";
import { Document, Packer, Paragraph, TextRun } from "docx";
import * as fs from "fs";
import JSZip from "jszip";
import * as path from "path";
import { orderedListReference } from "../lists/numberingReferences";
import { OrderedListStarts } from "../lists/orderedListStarts";

// Run with UPD_REF_XML=true to refresh the reference numbering.xml (captured before start numbers existed).
const UPD_REF_XML = process.env.UPD_REF_XML === "true";

type ListSpec = { start: number; level: number; items: number };

const numberingXml = async (lists: ListSpec[]) => {
	const starts = new OrderedListStarts();
	for (const { start, level } of lists) starts.add(start, level);
	const paragraphs = lists.flatMap(({ start, level, items }, instance) =>
		Array.from(
			{ length: items },
			(_, i) =>
				new Paragraph({
					children: [new TextRun(`item ${i}`)],
					numbering: { reference: orderedListReference(start, level), level, instance },
				}),
		),
	);
	const document = new Document({
		...(await getWordDocumentStyles(starts.entries())),
		sections: [{ children: paragraphs }],
	});
	const zip = await JSZip.loadAsync(await Packer.toBuffer(document));
	return zip.file("word/numbering.xml").async("string");
};

/** numId 1 is the default bullet numbering docx always writes; list instances follow in order. */
const abstractNumOf = (xml: string, instance: number) => {
	const num = xml.match(new RegExp(`<w:num w:numId="${2 + instance}">.*?</w:num>`))[0];
	const abstractNumId = num.match(/<w:abstractNumId w:val="(\d+)"/)[1];
	const abstractNum = xml.match(
		new RegExp(`<w:abstractNum w:abstractNumId="${abstractNumId}".*?</w:abstractNum>`),
	)[0];
	return { num, abstractNum, abstractNumId };
};

const levelOf = (abstractNum: string, level: number) =>
	abstractNum.match(new RegExp(`<w:lvl w:ilvl="${level}".*?</w:lvl>`))[0];

const prettyPrint = (xml: string) => xml.replace(/\r\n/g, "\n").replace(/>\s*</g, ">\n<").trim();

describe("Ordered list start number in the DOCX numbering", () => {
	test("a list started at 7 starts its level definition and its instance at 7", async () => {
		const xml = await numberingXml([{ start: 7, level: 0, items: 2 }]);
		const { num, abstractNum } = abstractNumOf(xml, 0);
		expect(levelOf(abstractNum, 0)).toContain('<w:start w:val="7"/>');
		expect(num).toContain('<w:startOverride w:val="7"/>');
	});

	test("a nested list started at 3 starts its own level at 3", async () => {
		const xml = await numberingXml([{ start: 3, level: 1, items: 2 }]);
		const { abstractNum } = abstractNumOf(xml, 0);
		expect(levelOf(abstractNum, 1)).toContain('<w:start w:val="3"/>');
		expect(levelOf(abstractNum, 1)).toContain("lowerLetter");
	});

	test("a third-level list started at 2 keeps roman numbering", async () => {
		const xml = await numberingXml([{ start: 2, level: 2, items: 1 }]);
		const { abstractNum } = abstractNumOf(xml, 0);
		expect(levelOf(abstractNum, 2)).toContain('<w:start w:val="2"/>');
		expect(levelOf(abstractNum, 2)).toContain("lowerRoman");
	});

	test("two lists started at 7 are two instances of one definition", async () => {
		const xml = await numberingXml([
			{ start: 7, level: 0, items: 1 },
			{ start: 7, level: 0, items: 1 },
		]);
		const first = abstractNumOf(xml, 0);
		const second = abstractNumOf(xml, 1);
		expect(second.abstractNumId).toBe(first.abstractNumId);
		expect(second.num).toContain('<w:startOverride w:val="7"/>');
	});

	test("zero on a nested level is kept, zero on the top level becomes 1 (docx 8.5)", async () => {
		const nested = abstractNumOf(await numberingXml([{ start: 0, level: 1, items: 1 }]), 0);
		expect(levelOf(nested.abstractNum, 1)).toContain('<w:start w:val="0"/>');
		const top = abstractNumOf(await numberingXml([{ start: 0, level: 0, items: 1 }]), 0);
		expect(levelOf(top.abstractNum, 0)).toContain('<w:start w:val="0"/>');
		expect(top.num).toContain('<w:startOverride w:val="1"/>');
	});

	test("a list started at 1 leaves the numbering exactly as before", async () => {
		const xml = await numberingXml([{ start: 1, level: 0, items: 2 }]);
		expect(xml).not.toContain("orderedList-");
		expect(xml.match(/<w:abstractNum /g)).toHaveLength(5);
		const referencePath = path.join(__dirname, "referenceNumbering.xml");
		if (UPD_REF_XML) await fs.promises.writeFile(referencePath, xml, "utf-8");
		expect(prettyPrint(xml)).toEqual(prettyPrint(await fs.promises.readFile(referencePath, "utf-8")));
	});
});
