import { formatShowIf, parseShowIf } from "./showIf";

describe("parseShowIf", () => {
	it("splits a comma list and drops blanks", () => {
		expect(parseShowIf("msk, kzn,,")).toEqual(["msk", "kzn"]);
	});
	it("keeps an array as is", () => {
		expect(parseShowIf(["msk"])).toEqual(["msk"]);
	});
	it("returns undefined for nothing", () => {
		expect(parseShowIf(undefined)).toBeUndefined();
		expect(parseShowIf("")).toBeUndefined();
		expect(parseShowIf([])).toBeUndefined();
		expect(parseShowIf(42)).toBeUndefined();
	});
});

describe("formatShowIf", () => {
	it("joins without spaces", () => {
		expect(formatShowIf(["msk", "kzn"])).toBe("msk,kzn");
	});
	it("returns undefined for an empty list", () => {
		expect(formatShowIf([])).toBeUndefined();
		expect(formatShowIf(null)).toBeUndefined();
	});
});
