// Not a dynamic import: WebKit evaluates a module worker's entry again when a chunk imports it, and the xlsx chunk
// did, so every later message was handled twice and a PDF found its buffer already given to pdf.js.
import * as xlsx from "@e965/xlsx";
import { DEFAULT_PARSE_MEMORY_BYTES } from "@ext/serach/modulith/resourceParse/resourceParseMemory";
import { readDocumentParagraphs } from "@ext/serach/modulith/resourceParse/worker/documentParagraphs";
import { OoxmlPackage } from "@ext/serach/modulith/resourceParse/worker/ooxmlPackage";
import {
	dateText,
	openWorkbook,
	type RowVisitor,
	readWorkbookRows,
	workbookMemoryBytes,
} from "@ext/serach/modulith/resourceParse/worker/workbookRows";
import {
	type InflateRaw,
	listZipEntries,
	readZipEntry,
	type ZipEntry,
} from "@ext/serach/modulith/resourceParse/worker/zipArchive";
import type { ArticleId, ArticleItems } from "@ics/article-search/article";
import { ArticleItemCollector } from "@ics/article-search/article";
import { DOMParser } from "@xmldom/xmldom";

const PRESENTATION_NS = "http://schemas.openxmlformats.org/presentationml/2006/main";
const DRAWING_NS = "http://schemas.openxmlformats.org/drawingml/2006/main";
const RELATIONSHIP_ATTR_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE_RELS_NS = "http://schemas.openxmlformats.org/package/2006/relationships";
const MARKUP_COMPATIBILITY_NS = "http://schemas.openxmlformats.org/markup-compatibility/2006";

const CELL_SEPARATOR = " | ";

// Memory taken per byte of sheet data, measured on numeric sheets: 64 MB of XML took 1.2 GB,
// 9.3 MB of xlsb records took 290 MB, a 10.4 MB xls took 1 GB.
const MEMORY_PER_XML_BYTE = 18;
const MEMORY_PER_BINARY_RECORD_BYTE = 32;
const MEMORY_PER_XLS_BYTE = 100;

// Every indexed row is an item of the search index: 100 000 rows took 770 MB of index, 20 000 rows 230 MB.
// Rows past the limit are not indexed; the file is still found by its name and its first rows.
export const MAX_INDEXED_SPREADSHEET_ROWS = 10_000;

const xmlParser = new DOMParser({ onError: () => {} });
const textDecoder = new TextDecoder();

export async function spreadsheetToArticleItems(
	articleId: ArticleId,
	title: string,
	data: Uint8Array,
	maxMemoryBytes = DEFAULT_PARSE_MEMORY_BYTES,
): Promise<ArticleItems<never> | undefined> {
	const collector = new ArticleItemCollector<never>(articleId, title);
	let rowsLeft = MAX_INDEXED_SPREADSHEET_ROWS;
	const visit: RowVisitor = {
		sheet: (name) => {
			if (rowsLeft > 0) collector.enterHeading(name, 1);
		},
		row: (cells) => {
			if (rowsLeft <= 0) return false;
			if (!cells.length) return true;
			collector.addText(cells.join(CELL_SEPARATOR));
			return --rowsLeft > 0;
		},
	};

	const entries = listZipEntries(data);
	const pkg = entries && new OoxmlPackage(data, entries, inflateRaw);
	const workbook = pkg && (await openWorkbook(pkg));
	if (workbook) {
		if (workbookMemoryBytes(workbook) > maxMemoryBytes) return undefined;
		await readWorkbookRows(pkg, workbook, visit);
		return collector.finish();
	}

	// An xls, xlsb or ods: the library builds the whole book, so its size decides whether it is read.
	if (estimateSpreadsheetMemory(data, entries) > maxMemoryBytes) return undefined;
	const book = xlsx.read(data, {
		type: "array",
		dense: true,
		cellDates: true,
		UTC: true,
		cellHTML: false,
		cellFormula: false,
	});
	for (const [i, name] of book.SheetNames.entries()) {
		if (book.Workbook?.Sheets?.[i]?.Hidden) continue;
		visit.sheet(name);
		for (const row of book.Sheets[name]["!data"] ?? []) {
			if (!visit.row((row ?? []).map((cell) => cellText(cell)).filter(Boolean))) break;
		}
		if (rowsLeft <= 0) break;
	}
	return collector.finish();
}

// A zipped workbook (xlsb, ods) is measured by the unpacked size of what the reader parses into cells, the
// sheets and shared strings, and by the plain size of every other entry it unpacks; an xls by its own size.
// A zip that cannot be listed is taken as too large.
function estimateSpreadsheetMemory(data: Uint8Array, entries: ZipEntry[] | undefined): number {
	if (!entries) return isZip(data) ? Number.POSITIVE_INFINITY : data.byteLength * MEMORY_PER_XLS_BYTE;
	return entries.reduce((sum, entry) => {
		if (!/(^|\/)(worksheets\/|sharedStrings\.|content\.xml$)/i.test(entry.name)) return sum + entry.size;
		const perByte = /\.bin$/i.test(entry.name) ? MEMORY_PER_BINARY_RECORD_BYTE : MEMORY_PER_XML_BYTE;
		return sum + entry.size * perByte;
	}, 0);
}

const isZip = (data: Uint8Array) => data[0] === 0x50 && data[1] === 0x4b;

const inflateRaw: InflateRaw = (data, size) =>
	// biome-ignore lint/style/useNamingConvention: the xlsx library exposes its raw inflate under this name
	(xlsx.CFB.utils as unknown as { _inflateRaw: InflateRaw })._inflateRaw(data, size);

function cellText(cell: { t?: string; v?: unknown; w?: string } | undefined): string {
	if (!cell) return "";
	if (cell.t === "d" && cell.v instanceof Date) return dateText(new Date(Math.round(cell.v.getTime() / 1000) * 1000));
	return (cell.w ?? (cell.v == null ? "" : String(cell.v))).trim();
}

/** A docx read a paragraph at a time: memory stays the same whatever the size of the document. */
export async function documentToArticleItems(
	articleId: ArticleId,
	title: string,
	data: Uint8Array,
): Promise<ArticleItems<never>> {
	const entries = listZipEntries(data);
	if (!entries) throw new Error(`${title} is not a zip archive`);
	const collector = new ArticleItemCollector<never>(articleId, title);
	const read = await readDocumentParagraphs(new OoxmlPackage(data, entries, inflateRaw), {
		heading: (text, level) => collector.enterHeading(text, level),
		paragraph: (text) => collector.addText(text),
	});
	if (!read) throw new Error(`${title} is not a Word document`);
	return collector.finish();
}

export async function presentationToArticleItems(
	articleId: ArticleId,
	title: string,
	data: Uint8Array,
	maxMemoryBytes = DEFAULT_PARSE_MEMORY_BYTES,
): Promise<ArticleItems<never> | undefined> {
	const entries = listZipEntries(data);
	if (!entries) throw new Error(`${title} is not a zip archive`);
	if (estimatePresentationMemory(entries) > maxMemoryBytes) return undefined;

	// Part names in an Office package are case-insensitive.
	const entryByPath = new Map(entries.map((entry) => [`/${entry.name.replace(/^\/+/, "")}`.toLowerCase(), entry]));
	const read = (path: string) => {
		const entry = entryByPath.get(path.toLowerCase());
		const bytes = entry && readZipEntry(data, entry, inflateRaw);
		// xmldom builds a DOM of its own; the code below uses only the standard part of it.
		return bytes
			? (xmlParser.parseFromString(textDecoder.decode(bytes), "text/xml") as unknown as Document)
			: undefined;
	};

	const collector = new ArticleItemCollector<never>(articleId, title);
	getSlidePathsInShowOrder(read).forEach((path, i) => {
		const slide = path && readSlide(read, path);
		if (!slide || isHidden(slide)) return;
		collector.enterHeading(`Слайд ${i + 1}`, 1);
		for (const paragraph of Array.from(slide.getElementsByTagNameNS(DRAWING_NS, "p"))) {
			if (isInsideFallback(paragraph)) continue;
			const text = paragraphText(paragraph);
			if (text) collector.addText(text);
		}
	});

	return collector.finish();
}

function readSlide(read: (path: string) => Document | undefined, path: string): Document | undefined {
	try {
		return read(path);
	} catch {
		return undefined;
	}
}

// A slide without a relationship keeps its place, so the numbers after it stay right.
function getSlidePathsInShowOrder(read: (path: string) => Document | undefined): (string | undefined)[] {
	const presentation = read("/ppt/presentation.xml");
	const rels = read("/ppt/_rels/presentation.xml.rels");
	if (!presentation || !rels) return [];

	const targetById = new Map<string, string>();
	for (const rel of Array.from(rels.getElementsByTagNameNS(PACKAGE_RELS_NS, "Relationship"))) {
		targetById.set(rel.getAttribute("Id"), rel.getAttribute("Target"));
	}

	return Array.from(presentation.getElementsByTagNameNS(PRESENTATION_NS, "sldId")).map((slideId) => {
		const target = targetById.get(slideId.getAttributeNS(RELATIONSHIP_ATTR_NS, "id"));
		return target ? partPath(target) : undefined;
	});
}

// Slides are parsed one at a time, so the deck takes the memory of its part list and of its largest slide.
function estimatePresentationMemory(entries: ZipEntry[]): number {
	const size = (pattern: RegExp) => entries.filter((entry) => pattern.test(entry.name)).map((entry) => entry.size);
	const partList = size(/^\/?ppt\/(_rels\/)?presentation\.xml(\.rels)?$/i).reduce((sum, bytes) => sum + bytes, 0);
	const largestSlide = Math.max(0, ...size(/^\/?ppt\/slides\/[^/]+\.xml$/i));
	return (partList + largestSlide) * MEMORY_PER_XML_BYTE;
}

// show is an xsd:boolean, so a hidden slide may say "false" as well as "0".
const isHidden = (slide: Document) => ["0", "false"].includes(slide.documentElement.getAttribute("show") ?? "");

function partPath(target: string): string {
	const path = new URL(target, "file:///ppt/").pathname;
	try {
		return decodeURIComponent(path);
	} catch {
		return path;
	}
}

// A shape saved for newer and older PowerPoint has two copies of its text; only the first is indexed.
function isInsideFallback(node: Node): boolean {
	for (let parent = node.parentNode; parent; parent = parent.parentNode) {
		const element = parent as Element;
		if (element.localName === "Fallback" && element.namespaceURI === MARKUP_COMPATIBILITY_NS) return true;
	}
	return false;
}

function paragraphText(paragraph: Element): string {
	return Array.from(paragraph.childNodes)
		.map((node) => {
			const element = node as Element;
			if (element.namespaceURI !== DRAWING_NS) return "";
			if (element.localName === "br") return " ";
			if (element.localName !== "r" && element.localName !== "fld") return "";
			return Array.from(element.getElementsByTagNameNS(DRAWING_NS, "t"))
				.map((t) => t.textContent ?? "")
				.join("");
		})
		.join("")
		.trim();
}
