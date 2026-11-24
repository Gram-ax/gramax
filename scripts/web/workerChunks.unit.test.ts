import { findChunksImportingWorkerEntry } from "./workerChunks";

describe("findChunksImportingWorkerEntry", () => {
	it("finds a lazy chunk of a worker that imports the worker's entry", () => {
		const files = new Map([
			["resourceParse.web.worker-A1.js", 'export const a = 1; const load = () => import("./xlsx-B2.js");'],
			["xlsx-B2.js", 'import { a } from "./resourceParse.web.worker-A1.js"; export const x = a;'],
		]);

		expect(findChunksImportingWorkerEntry(files)).toEqual(
			new Map([["resourceParse.web.worker-A1.js", ["xlsx-B2.js"]]]),
		);
	});

	it("follows chunks imported by other chunks, in minified form", () => {
		const files = new Map([
			["search.worker-A1.js", 'import"./shared-C3.js";'],
			["shared-C3.js", 'const l=()=>import("./deep-D4.js");'],
			["deep-D4.js", 'import{a as b}from"./search.worker-A1.js";'],
		]);

		expect(findChunksImportingWorkerEntry(files)).toEqual(new Map([["search.worker-A1.js", ["deep-D4.js"]]]));
	});

	it("passes workers whose chunks keep to themselves", () => {
		const files = new Map([
			["excelParse.worker-A1.js", 'const l = () => import("./xlsx-B2.js");'],
			["xlsx-B2.js", "export const x = 1;"],
			["index-E5.js", 'import { a } from "./excelParse.worker-A1.js";'],
		]);

		expect(findChunksImportingWorkerEntry(files)).toEqual(new Map());
	});
});
