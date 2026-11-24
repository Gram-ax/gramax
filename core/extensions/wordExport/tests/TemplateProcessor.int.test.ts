import { initBackendModules } from "@app/resolveModule/backend";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { orderedListReference } from "@ext/wordExport/lists/numberingReferences";
import TemplateProcessor, { CONTENT_PLACEHOLDER } from "@ext/wordExport/TemplateProcessor";
import { DOMParser, type Document as XmlDocument, type Element as XmlElement } from "@xmldom/xmldom";
import {
	type ISectionOptions,
	Packer,
	Paragraph,
	Table,
	TableCell,
	TableRow,
	WidthType,
	Document as WordDocument,
} from "docx";
import JSZip from "jszip";

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const TEMPLATE_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml";
const DOCUMENT_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";
const TEMPLATE_CREATED = "2001-01-01T00:00:00.000Z";

const levels = [0, 1].map((ilvl) => `<w:lvl w:ilvl="${ilvl}"><w:start w:val="1"/><w:numFmt w:val="decimal"/></w:lvl>`);

// TaskList is linked through numStyleLink, the way Word links a definition that only refers to a list style.
const TEMPLATE_NUMBERING = `<w:numbering ${W}>
<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="multilevel"/><w:styleLink w:val="OrderedList"/>${levels.join("")}</w:abstractNum>
<w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="multilevel"/><w:styleLink w:val="BulletList"/>${levels.join("")}</w:abstractNum>
<w:abstractNum w:abstractNumId="3"><w:numStyleLink w:val="TaskList"/></w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>
<w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num>
<w:num w:numId="3"><w:abstractNumId w:val="3"/></w:num>
</w:numbering>`;

/** A .dotx the way a user uploads it: its own list styles, template content type, an old creation date. */
const createTemplate = async (): Promise<Buffer> => {
	const blank = new WordDocument({ sections: [{ children: [new Paragraph(`{{${CONTENT_PLACEHOLDER}}}`)] }] });
	const zip = await JSZip.loadAsync(await Packer.toBuffer(blank));
	zip.file("word/numbering.xml", TEMPLATE_NUMBERING);
	zip.file("word/settings.xml", `<w:settings ${W}></w:settings>`);
	const core = await zip.file("docProps/core.xml").async("string");
	zip.file("docProps/core.xml", core.replace(/(<dcterms:created[^>]*>)[^<]*/, `$1${TEMPLATE_CREATED}`));
	const contentTypes = await zip.file("[Content_Types].xml").async("string");
	zip.file("[Content_Types].xml", contentTypes.replaceAll(DOCUMENT_TYPE, TEMPLATE_TYPE));
	return zip.generateAsync({ type: "nodebuffer" });
};

const merge = async (sections: ISectionOptions[], documentProps?: Record<string, string>) => {
	const result = await new TemplateProcessor(await createTemplate(), sections, documentProps).merge();
	const zip = await JSZip.loadAsync(result);
	const read = (path: string) => zip.file(path).async("string");
	const parse = async (path: string) => new DOMParser().parseFromString(await read(path), "application/xml");
	return { read, parse };
};

const listItem = (text: string, reference: string, level = 0, instance = 0) =>
	new Paragraph({ text, numbering: { reference, level, instance } });

const elements = (node: XmlDocument | XmlElement, tag: string): XmlElement[] =>
	Array.from(node.getElementsByTagName(tag));

const numIdOf = (document: XmlDocument, text: string) => {
	const paragraph = elements(document, "w:p").find((p) => p.textContent === text);
	return paragraph.getElementsByTagName("w:numId")[0].getAttribute("w:val");
};

const numOf = (numbering: XmlDocument, numId: string) =>
	elements(numbering, "w:num").find((num) => num.getAttribute("w:numId") === numId);

const linkedStyleOf = (numbering: XmlDocument, numId: string) => {
	const abstractId = numOf(numbering, numId).getElementsByTagName("w:abstractNumId")[0].getAttribute("w:val");
	const abstractNum = elements(numbering, "w:abstractNum").find(
		(a) => a.getAttribute("w:abstractNumId") === abstractId,
	);
	const link =
		abstractNum.getElementsByTagName("w:styleLink")[0] ?? abstractNum.getElementsByTagName("w:numStyleLink")[0];
	return link.getAttribute("w:val");
};

describe("TemplateProcessor.merge", () => {
	beforeAll(async () => {
		await initBackendModules();
	});

	// gh#919: "taskListChecked" must not be shadowed by "taskList", or its placeholder stays in w:numId.
	test.each([
		["ordered", "orderedList", "OrderedList"],
		["bullet", "bulletList", "BulletList"],
		["task", "taskList", "TaskList"],
		["checked task", "taskListChecked", "TaskList"],
	])("gives a %s list its own numbering cloned from the template's list style", async (text, reference, style) => {
		const { parse } = await merge([{ children: [listItem(text, reference)] }]);
		const document = await parse("word/document.xml");
		const numbering = await parse("word/numbering.xml");

		const numId = numIdOf(document, text);
		expect(Number(numId)).toBeGreaterThan(3);
		expect(linkedStyleOf(numbering, numId)).toBe(style);
	});

	test.each([
		["a top-level start", orderedListReference(7, 0), 0, '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="7"/>'],
		["a nested start", orderedListReference(3, 1), 1, '<w:lvlOverride w:ilvl="1"><w:startOverride w:val="3"/>'],
		[
			"zero on the top level, as 1 like the plain export",
			orderedListReference(0, 0),
			0,
			'<w:startOverride w:val="1"/>',
		],
	])("starts an ordered list from %s", async (_, reference, level, override) => {
		const { parse, read } = await merge([{ children: [listItem("item", reference, level)] }]);
		const numId = numIdOf(await parse("word/document.xml"), "item");

		const num = numOf(await parse("word/numbering.xml"), numId);
		expect(num.toString()).toContain(override);
		expect(await read("word/numbering.xml")).not.toMatch(/<w:start w:val="(7|3|0)"/);
	});

	test("leaves a list that starts at 1 without an override", async () => {
		const { parse } = await merge([{ children: [listItem("item", orderedListReference(1, 0))] }]);
		const numId = numIdOf(await parse("word/document.xml"), "item");

		expect(numOf(await parse("word/numbering.xml"), numId).getElementsByTagName("w:lvlOverride")).toHaveLength(0);
	});

	test("gives every list of the document a numbering of its own and keeps one list on one numbering", async () => {
		const reference = orderedListReference(7, 0);
		const { parse } = await merge([
			{ children: [listItem("first", reference, 0, 1), listItem("first again", reference, 0, 1)] },
			{ children: [listItem("second", reference, 0, 2)] },
		]);
		const document = await parse("word/document.xml");

		expect(numIdOf(document, "first")).toBe(numIdOf(document, "first again"));
		expect(numIdOf(document, "first")).not.toBe(numIdOf(document, "second"));
	});

	test("keeps only the table properties the template styles do not own", async () => {
		const cell = new TableCell({
			children: [new Paragraph("cell")],
			width: { size: 50, type: WidthType.PERCENTAGE },
		});
		const table = new Table({
			rows: [new TableRow({ children: [cell], cantSplit: true, height: { value: 300, rule: "exact" } })],
		});

		const { parse } = await merge([{ children: [table] }]);
		const document = await parse("word/document.xml");
		const childTags = (tag: string) =>
			elements(document, tag).flatMap((el) => Array.from(el.childNodes).map((child) => child.nodeName));

		const templateOwned = (tag: string) => !["w:tblStyle", "w:tblInd", "w:tblLook"].includes(tag);
		expect(childTags("w:tblPr").filter(templateOwned)).toEqual([]);
		expect(childTags("w:trPr")).toEqual(["w:cantSplit"]);
		expect(childTags("w:tcPr")).toEqual(["w:tcW"]);
	});

	test("writes the document properties and stamps the export time over the template's", async () => {
		const { parse } = await merge([{ children: [new Paragraph("text")] }], {
			title: "Demo",
			lastModifiedBy: "Tester",
		});
		const core = await parse("docProps/core.xml");

		expect(core.getElementsByTagName("dc:title")[0].textContent).toBe("Demo");
		expect(core.getElementsByTagName("cp:lastModifiedBy")[0].textContent).toBe("Tester");
		const created = Date.parse(core.getElementsByTagName("dcterms:created")[0].textContent);
		expect(created).toBeGreaterThan(Date.parse(TEMPLATE_CREATED));
	});

	test("turns the template into a document that updates its fields on open", async () => {
		const { read, parse } = await merge([{ children: [new Paragraph("text")] }]);

		const documentPart = elements(await parse("[Content_Types].xml"), "Override").find(
			(override) => override.getAttribute("PartName") === "/word/document.xml",
		);
		expect(documentPart.getAttribute("ContentType")).toBe(DOCUMENT_TYPE);
		expect(await read("[Content_Types].xml")).not.toContain(TEMPLATE_TYPE);
		const settings = await parse("word/settings.xml");
		expect(settings.getElementsByTagName("w:updateFields")[0].getAttribute("w:val")).toBe("true");
	});

	test("reports a template it cannot unpack as a processing error", async () => {
		await expect(new TemplateProcessor(Buffer.from("not a docx"), []).merge()).rejects.toBeInstanceOf(DefaultError);
	});
});
