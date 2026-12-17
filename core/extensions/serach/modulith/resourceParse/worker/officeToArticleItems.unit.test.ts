import * as xlsx from "@e965/xlsx";
import { readFileSync } from "fs";
import { resolve } from "path";
import {
	documentToArticleItems,
	MAX_INDEXED_SPREADSHEET_ROWS,
	presentationToArticleItems,
	spreadsheetToArticleItems,
} from "./officeToArticleItems";

const sample = (name: string) => new Uint8Array(readFileSync(resolve(__dirname, "fixtures", name)));
const texts = (items: { entries: { text: string }[] }) => items.entries.map((entry) => entry.text);

describe("spreadsheet text for search", () => {
	test("indexes every row of every visible sheet under the sheet name, cells joined by a bar", async () => {
		const items = await spreadsheetToArticleItems("a" as never, "tarify.xlsx", sample("tarify.xlsx"));

		expect(texts(items)).toEqual([
			"tarify.xlsx",
			"Дебетовые",
			"Карта | Обслуживание | Кешбэк",
			"Классик | 0 ₽ | кешбэк 1%",
			"Выпуск | 02.01.2026",
			"многострочная | первая\nвторая",
			"Время | 09:30 | 02.01.2026 14:05 | 12:30:45",
			"Кредитные",
			"Золотая | 99 ₽ | creditmarker",
		]);
	});

	test("leaves a hidden sheet out", async () => {
		const items = await spreadsheetToArticleItems("a" as never, "tarify.xlsx", sample("tarify.xlsx"));

		expect(texts(items).join("\n")).not.toContain("hiddensheetmarker");
	});

	test("reads only the parts the workbook refers to, not a 30 MB entry beside them", async () => {
		const items = await spreadsheetToArticleItems("a" as never, "huge.xlsx", sample("huge.xlsx"), 1024 * 1024);

		expect(texts(items)).toContain("Золотая | 99 ₽ | creditmarker");
	});

	test("reads a sheet row by row, however far above the memory limit it unpacks", async () => {
		const book = xlsx.utils.book_new();
		const rows = Array.from({ length: MAX_INDEXED_SPREADSHEET_ROWS }, (_, i) => [i, i * 2, i * 3, i * 4, i * 5]);
		xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet(rows), "Числа");
		const data = new Uint8Array(xlsx.write(book, { type: "array", bookType: "xlsx" }));

		const items = texts(await spreadsheetToArticleItems("a" as never, "numbers.xlsx", data, 64 * 1024));

		expect(items.at(-1)).toBe(
			`${MAX_INDEXED_SPREADSHEET_ROWS - 1} | ${(MAX_INDEXED_SPREADSHEET_ROWS - 1) * 2} | ${(MAX_INDEXED_SPREADSHEET_ROWS - 1) * 3} | ${(MAX_INDEXED_SPREADSHEET_ROWS - 1) * 4} | ${(MAX_INDEXED_SPREADSHEET_ROWS - 1) * 5}`,
		);
	});

	test("leaves a workbook whose shared strings take more memory than the limit to its name", async () => {
		const book = xlsx.utils.book_new();
		const rows = Array.from({ length: 1000 }, (_, i) => [`строка ${i}`]);
		xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet(rows), "Текст");
		const data = new Uint8Array(xlsx.write(book, { type: "array", bookType: "xlsx", bookSST: true }));

		expect(await spreadsheetToArticleItems("a" as never, "strings.xlsx", data, 1024)).toBeUndefined();
		expect(texts(await spreadsheetToArticleItems("a" as never, "strings.xlsx", data))).toContain("строка 999");
	});

	test("reads the same text where the webview cannot unpack a stream", async () => {
		const streamed = texts(await spreadsheetToArticleItems("a" as never, "tarify.xlsx", sample("tarify.xlsx")));
		const native = globalThis.DecompressionStream;
		try {
			Reflect.deleteProperty(globalThis, "DecompressionStream");
			expect(texts(await spreadsheetToArticleItems("a" as never, "tarify.xlsx", sample("tarify.xlsx")))).toEqual(
				streamed,
			);
		} finally {
			globalThis.DecompressionStream = native;
		}
	});

	test("indexes no more rows than the limit, across all sheets", async () => {
		const book = xlsx.utils.book_new();
		const rows = Array.from({ length: MAX_INDEXED_SPREADSHEET_ROWS + 5 }, (_, i) => [`row${i}`]);
		xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet(rows), "Первый");
		xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([["secondsheetrow"]]), "Второй");
		const data = new Uint8Array(xlsx.write(book, { type: "array", bookType: "xlsx" }));

		const items = texts(await spreadsheetToArticleItems("a" as never, "big.xlsx", data));

		expect(items.filter((text) => text.startsWith("row"))).toHaveLength(MAX_INDEXED_SPREADSHEET_ROWS);
		expect(items).not.toContain("secondsheetrow");
	});

	test("reads an xlsb workbook", async () => {
		const book = xlsx.utils.book_new();
		xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([["xlsbmarker", 5]]), "Лист1");
		const data = new Uint8Array(xlsx.write(book, { type: "array", bookType: "xlsb" }));

		expect(texts(await spreadsheetToArticleItems("a" as never, "f.xlsb", data))).toEqual([
			"f.xlsb",
			"Лист1",
			"xlsbmarker | 5",
		]);
	});

	test("reads a small sheet next to a large picture", async () => {
		const items = await spreadsheetToArticleItems("a" as never, "with-picture.xlsx", sample("with-picture.xlsx"));

		expect(texts(items)).toContain("Золотая | 99 ₽ | creditmarker");
	});

	test("takes an xls that would need more memory than the limit as too large", async () => {
		expect(
			await spreadsheetToArticleItems("a" as never, "big.xls", new Uint8Array(6 * 1024 * 1024)),
		).toBeUndefined();
	});

	test.each([
		["tarify.xls", "Лист1", "legacyexcelmarker"],
		["tarify.ods", "Sheet1", "odsmarker"],
	])("reads %s the same way", async (name, sheet, marker) => {
		const items = await spreadsheetToArticleItems("a" as never, name, sample(name));

		expect(texts(items)).toEqual([name, sheet, marker]);
	});
});

describe("document text for search", () => {
	test("indexes paragraphs under their headings, table cells and runs split by a tab or a line break", async () => {
		const items = await documentToArticleItems("a" as never, "otchet.docx", sample("otchet.docx"));

		expect(items.entries.map(({ text, isTitle }) => [text, isTitle])).toEqual([
			["otchet.docx", true],
			["Раздел", true],
			["Текст абзаца", false],
			["Подраздел", true],
			["ячейка1", false],
			["ячейка2", false],
			["до после строка", false],
		]);
	});

	test("does not take a file that is not a zip archive for a document", async () => {
		await expect(
			documentToArticleItems("a" as never, "fake.docx", new TextEncoder().encode("not a document")),
		).rejects.toThrow();
	});
});

describe("presentation text for search", () => {
	test("indexes slides in show order with their show number, skipping a hidden slide", async () => {
		const items = await presentationToArticleItems("a" as never, "obuchenie.pptx", sample("obuchenie.pptx"));

		expect(texts(items)).toEqual([
			"obuchenie.pptx",
			"Слайд 1",
			"slidemarker11",
			"Слайд 2",
			"slidemarker1",
			"Слайд 3",
			"slidemarker2",
			"Слайд 4",
			"slidemarker3",
			"tablemarker",
			"groupmarker",
			"Слайд 5",
			"slidemarker4",
			"Слайд 7",
			"slidemarker6",
			"Слайд 8",
			"slidemarker7",
			"linebreakfirst linebreaksecond",
			"Слайд 9",
			"slidemarker8",
			"Слайд 10",
			"slidemarker9",
			"Слайд 11",
			"slidemarker10",
		]);
	});

	test("skips a slide that is not valid XML and keeps the rest of the deck", async () => {
		const items = await presentationToArticleItems("a" as never, "broken-slide.pptx", sample("broken-slide.pptx"));

		expect(texts(items)).not.toContain("slidemarker2");
		expect(texts(items)).not.toContain("Слайд 3");
		expect(texts(items)).toEqual(expect.arrayContaining(["Слайд 2", "slidemarker1", "Слайд 4", "slidemarker3"]));
	});

	test("skips a hidden slide marked false as well as 0", async () => {
		const items = await presentationToArticleItems("a" as never, "hidden-false.pptx", sample("hidden-false.pptx"));

		expect(texts(items)).not.toContain("hiddenslidemarker");
		expect(texts(items)).not.toContain("Слайд 6");
		expect(texts(items)).toEqual(expect.arrayContaining(["Слайд 5", "slidemarker4", "Слайд 7", "slidemarker6"]));
	});

	test("leaves a deck whose slide would take too much memory to its name", async () => {
		expect(
			await presentationToArticleItems("a" as never, "huge-slide.pptx", sample("huge-slide.pptx")),
		).toBeUndefined();
	});

	test("does not take a file that is not a zip archive for a deck", async () => {
		await expect(
			presentationToArticleItems("a" as never, "fake.pptx", new TextEncoder().encode("not a deck")),
		).rejects.toThrow("fake.pptx is not a zip archive");
	});
});
