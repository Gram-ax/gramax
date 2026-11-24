import { getResourceParseFormat } from "./ResourceParseClient";

describe("attachment format for search", () => {
	test.each([
		["pdf", "pdf"],
		["PDF", "pdf"],
		["docx", "docx"],
		["xlsx", "spreadsheet"],
		["XLSX", "spreadsheet"],
		["xls", "spreadsheet"],
		["xlsm", "spreadsheet"],
		["xlsb", "spreadsheet"],
		["xltx", "spreadsheet"],
		["ods", "spreadsheet"],
		["pptx", "presentation"],
		["Pptm", "presentation"],
	])("parses .%s as %s", (extension, format) => {
		expect(getResourceParseFormat(extension)).toBe(format);
	});

	test.each(["doc", "ppt", "png", "", undefined])("does not parse .%s", (extension) => {
		expect(getResourceParseFormat(extension)).toBeUndefined();
	});
});
