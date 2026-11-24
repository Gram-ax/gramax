// Not a dynamic import: WebKit evaluates a module worker's entry again when a chunk imports it, and the xlsx chunk
// did, so every later message was handled twice and a PDF found its buffer already given to pdf.js.
import * as xlsx from "@e965/xlsx";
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

export const MAX_OFFICE_MEMORY_BYTES = 500 * 1024 * 1024;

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
): Promise<ArticleItems<never> | undefined> {
	if (estimateSpreadsheetMemory(data) > MAX_OFFICE_MEMORY_BYTES) return undefined;

	const workbook = xlsx.read(data, {
		type: "array",
		dense: true,
		cellDates: true,
		UTC: true,
		cellHTML: false,
		cellFormula: false,
	});
	const collector = new ArticleItemCollector<never>(articleId, title);
	let rowsLeft = MAX_INDEXED_SPREADSHEET_ROWS;

	workbook.SheetNames.forEach((name, i) => {
		if (workbook.Workbook?.Sheets?.[i]?.Hidden || rowsLeft <= 0) return;
		collector.enterHeading(name, 1);
		for (const row of workbook.Sheets[name]["!data"] ?? []) {
			if (rowsLeft <= 0) break;
			const text = (row ?? [])
				.map((cell) => cellText(cell))
				.filter(Boolean)
				.join(CELL_SEPARATOR);
			if (!text) continue;
			collector.addText(text);
			rowsLeft--;
		}
	});

	return collector.finish();
}

// A zipped workbook (xlsx, ods, xlsb) is measured by the unpacked size of what the reader parses into cells, the
// sheets and shared strings, and by the plain size of every other entry it unpacks; an xls by its own size.
// A zip that cannot be listed is taken as too large.
function estimateSpreadsheetMemory(data: Uint8Array): number {
	const entries = listZipEntries(data);
	if (!entries) return isZip(data) ? Number.POSITIVE_INFINITY : data.byteLength * MEMORY_PER_XLS_BYTE;
	return entries.reduce((sum, entry) => {
		if (!/(^|\/)(worksheets\/|sharedStrings\.|content\.xml$)/i.test(entry.name)) return sum + entry.size;
		const perByte = /\.bin$/i.test(entry.name) ? MEMORY_PER_BINARY_RECORD_BYTE : MEMORY_PER_XML_BYTE;
		return sum + entry.size * perByte;
	}, 0);
}

const isZip = (data: Uint8Array) => data[0] === 0x50 && data[1] === 0x4b;

function cellText(cell: { t?: string; v?: unknown; w?: string } | undefined): string {
	if (!cell) return "";
	if (cell.t === "d" && cell.v instanceof Date) return dateText(new Date(Math.round(cell.v.getTime() / 1000) * 1000));
	return (cell.w ?? (cell.v == null ? "" : String(cell.v))).trim();
}

// The xlsx formatter shows dates as m/d/yy and fails on dd.mm.yyyy, so dates are written the way Russian Excel shows them.
// A time without a date comes as a day of 1899. Excel stores time as a fraction of a day, so it is rounded to the second.
function dateText(value: Date): string {
	const pad = (n: number) => String(n).padStart(2, "0");
	const seconds = value.getUTCSeconds() ? `:${pad(value.getUTCSeconds())}` : "";
	const time = `${pad(value.getUTCHours())}:${pad(value.getUTCMinutes())}${seconds}`;
	if (value.getUTCFullYear() < 1900) return time;
	const date = `${pad(value.getUTCDate())}.${pad(value.getUTCMonth() + 1)}.${value.getUTCFullYear()}`;
	return value.getUTCHours() || value.getUTCMinutes() || value.getUTCSeconds() ? `${date} ${time}` : date;
}

export async function presentationToArticleItems(
	articleId: ArticleId,
	title: string,
	data: Uint8Array,
): Promise<ArticleItems<never> | undefined> {
	const entries = listZipEntries(data);
	if (!entries) throw new Error(`${title} is not a zip archive`);
	if (estimatePresentationMemory(entries) > MAX_OFFICE_MEMORY_BYTES) return undefined;

	// biome-ignore lint/style/useNamingConvention: the xlsx library exposes its raw inflate under this name
	const inflateRaw = (xlsx.CFB.utils as unknown as { _inflateRaw: InflateRaw })._inflateRaw;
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
