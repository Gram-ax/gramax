import * as xlsx from "@e965/xlsx";
import { readFileSync } from "fs";
import { resolve } from "path";
import {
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

	test("does not read a workbook whose XML unpacks above the limit, however small the file", async () => {
		expect(await spreadsheetToArticleItems("a" as never, "huge.xlsx", sample("huge.xlsx"))).toBeUndefined();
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
