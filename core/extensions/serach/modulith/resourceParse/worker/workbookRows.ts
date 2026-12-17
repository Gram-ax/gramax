import * as xlsx from "@e965/xlsx";
import {
	attributeByLocalName,
	type OoxmlPackage,
	relationshipOfType,
} from "@ext/serach/modulith/resourceParse/worker/ooxmlPackage";
import type { ZipEntry } from "@ext/serach/modulith/resourceParse/worker/zipArchive";

/** An xlsx, xlsm or xltx workbook: its parts found, nothing of its sheets read yet. */
export type Workbook = {
	sheets: { name: string; hidden: boolean; part: ZipEntry | undefined }[];
	sharedStrings: ZipEntry | undefined;
	styles: ZipEntry | undefined;
	date1904: boolean;
};

export type RowVisitor = {
	sheet(name: string): void;
	/** `false` stops the reading. */
	row(cells: string[]): boolean;
};

/** `undefined` for a package that is no such workbook: an xlsb, a document, a zip of something else. */
export async function openWorkbook(pkg: OoxmlPackage): Promise<Workbook | undefined> {
	const main = await pkg.mainPart();
	if (!main || !/(^|\/)workbook\.xml$/i.test(main.path)) return undefined;

	const rels = await pkg.relationships(main.path);
	const workbook: Workbook = {
		sheets: [],
		sharedStrings: pkg.part(relationshipOfType(rels, "sharedStrings")?.path ?? ""),
		styles: pkg.part(relationshipOfType(rels, "styles")?.path ?? ""),
		date1904: false,
	};
	await pkg.read(main.entry, {
		open: (name, attributes) => {
			if (name === "workbookPr") workbook.date1904 = ["1", "true"].includes(attributes.date1904);
			if (name !== "sheet") return;
			const rel = rels.get(attributeByLocalName(attributes, "id") ?? "");
			workbook.sheets.push({
				name: attributes.name ?? "",
				hidden: attributes.state === "hidden" || attributes.state === "veryHidden",
				part: rel && pkg.part(rel.path),
			});
		},
	});
	return workbook;
}

/** What reading takes in memory: the shared strings as text, every other part goes through a piece at a time. */
export const workbookMemoryBytes = (workbook: Workbook) => (workbook.sharedStrings?.size ?? 0) * 2;

/** The text of each cell of each visible sheet, row by row, formatted the way Russian Excel shows it. */
export async function readWorkbookRows(pkg: OoxmlPackage, workbook: Workbook, visit: RowVisitor): Promise<void> {
	const strings = await readSharedStrings(pkg, workbook.sharedStrings);
	const formats = await readCellFormats(pkg, workbook.styles);
	const text = (cell: CellValue) => cellText(cell, strings, formats, workbook.date1904);

	let stopped = false;
	for (const sheet of workbook.sheets) {
		if (sheet.hidden || !sheet.part) continue;
		visit.sheet(sheet.name);
		let row: string[] = [];
		let cell: CellValue | undefined;
		let collecting = false;
		let phonetic = 0;
		await pkg.read(
			sheet.part,
			{
				open: (name, attributes) => {
					if (name === "row") row = [];
					else if (name === "c")
						cell = { type: attributes.t ?? "n", style: Number(attributes.s ?? 0), value: "" };
					else if (name === "rPh") phonetic++;
					else if (cell && (name === "v" || (name === "t" && !phonetic))) collecting = true;
				},
				text: (value) => {
					if (collecting && cell) cell.value += value;
				},
				close: (name) => {
					if (name === "v" || name === "t") collecting = false;
					else if (name === "rPh") phonetic--;
					else if (name === "c" && cell) {
						row.push(text(cell));
						cell = undefined;
					} else if (name === "row") stopped = !visit.row(row.filter(Boolean));
				},
			},
			() => stopped,
		);
		if (stopped) return;
	}
}

async function readSharedStrings(pkg: OoxmlPackage, part: ZipEntry | undefined) {
	const strings: string[] = [];
	if (!part) return strings;
	let current = "";
	let collecting = false;
	let phonetic = 0;
	await pkg.read(part, {
		open: (name) => {
			if (name === "si") current = "";
			else if (name === "rPh") phonetic++;
			else if (name === "t" && !phonetic) collecting = true;
		},
		text: (value) => {
			if (collecting) current += value;
		},
		close: (name) => {
			if (name === "t") collecting = false;
			else if (name === "rPh") phonetic--;
			else if (name === "si") strings.push(current);
		},
	});
	return strings;
}

/** The number format of each cell style, by the style's index. */
async function readCellFormats(pkg: OoxmlPackage, part: ZipEntry | undefined) {
	const builtIn = xlsx.SSF.get_table() as Record<number, string>;
	const custom = new Map<number, string>();
	const formats: string[] = [];
	if (!part) return formats;
	let inCellFormats = false;
	await pkg.read(part, {
		open: (name, attributes) => {
			if (name === "numFmt") custom.set(Number(attributes.numFmtId), attributes.formatCode ?? "General");
			else if (name === "cellXfs") inCellFormats = true;
			else if (name === "xf" && inCellFormats) {
				const id = Number(attributes.numFmtId ?? 0);
				formats.push(custom.get(id) ?? builtIn[id] ?? "General");
			}
		},
		close: (name) => {
			if (name === "cellXfs") inCellFormats = false;
		},
	});
	return formats;
}

type CellValue = { type: string; style: number; value: string };

function cellText({ type, style, value }: CellValue, strings: string[], formats: string[], date1904: boolean): string {
	switch (type) {
		case "s":
			return (strings[Number(value)] ?? "").trim();
		case "b":
			return value === "1" ? "TRUE" : "FALSE";
		case "d":
			return value ? dateText(new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`)) : "";
		case "n":
			return value ? numberText(Number(value), formats[style] ?? "General", date1904) : "";
		default:
			return value.trim();
	}
}

function numberText(value: number, format: string, date1904: boolean): string {
	if (xlsx.SSF.is_date(format)) return dateText(serialDate(value, date1904));
	try {
		return xlsx.SSF.format(format, value);
	} catch {
		// A format the formatter cannot read is the file's: the plain number is still found.
		return String(value);
	}
}

// Excel counts days from 1900, taking 1900 for a leap year as Lotus did: before its 29 February the days are one off.
function serialDate(serial: number, date1904: boolean): Date {
	const days = date1904 ? serial + 1462 : serial < 60 && serial >= 1 ? serial + 1 : serial;
	return new Date(Math.round((days - 25569) * 86400) * 1000);
}

// The xlsx formatter shows dates as m/d/yy and fails on dd.mm.yyyy, so dates are written the way Russian Excel shows them.
// A time without a date comes as a day of 1899. Excel stores time as a fraction of a day, so it is rounded to the second.
export function dateText(value: Date): string {
	const pad = (n: number) => String(n).padStart(2, "0");
	const seconds = value.getUTCSeconds() ? `:${pad(value.getUTCSeconds())}` : "";
	const time = `${pad(value.getUTCHours())}:${pad(value.getUTCMinutes())}${seconds}`;
	if (value.getUTCFullYear() < 1900) return time;
	const date = `${pad(value.getUTCDate())}.${pad(value.getUTCMonth() + 1)}.${value.getUTCFullYear()}`;
	return value.getUTCHours() || value.getUTCMinutes() || value.getUTCSeconds() ? `${date} ${time}` : date;
}
