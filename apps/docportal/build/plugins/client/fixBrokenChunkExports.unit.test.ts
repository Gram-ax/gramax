import fs from "fs";
import os from "os";
import path from "path";
import { fixBrokenChunkExports } from "./fixBrokenChunkExports";

const fixed = (source: string): string => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chunk-exports-"));
	const file = path.join(dir, "chunk.js");
	fs.writeFileSync(file, source, "utf8");
	fixBrokenChunkExports(dir);
	const result = fs.readFileSync(file, "utf8");
	fs.rmSync(dir, { recursive: true });
	return result;
};

describe("fixBrokenChunkExports", () => {
	test("stubs an exported name the chunk never declares", () => {
		expect(fixed("export{a as b};")).toBe("var a=void 0;\nexport{a as b};");
	});

	test.each([
		["a function", "function a(){}"],
		["a generator", "function*a(){}"],
		["an async generator", "async function*a(){}"],
		["a generator with a space before its name", "function* a(){}"],
		["a class", "class a{}"],
	])("leaves %s alone: a stub would declare its name twice", (_, declaration) => {
		const source = `${declaration}export{a};`;

		expect(fixed(source)).toBe(source);
	});

	test("shifts the source map of a patched chunk by the line the stubs add", () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chunk-exports-"));
		fs.writeFileSync(path.join(dir, "chunk.js"), "export{a as b};", "utf8");
		fs.writeFileSync(path.join(dir, "chunk.js.map"), JSON.stringify({ version: 3, mappings: "AAAA" }), "utf8");
		fs.writeFileSync(path.join(dir, "ok.js"), "var a=1;export{a};", "utf8");
		fs.writeFileSync(path.join(dir, "ok.js.map"), JSON.stringify({ version: 3, mappings: "AAAA" }), "utf8");

		fixBrokenChunkExports(dir);

		expect(JSON.parse(fs.readFileSync(path.join(dir, "chunk.js.map"), "utf8")).mappings).toBe(";AAAA");
		expect(JSON.parse(fs.readFileSync(path.join(dir, "ok.js.map"), "utf8")).mappings).toBe("AAAA");
		fs.rmSync(dir, { recursive: true });
	});
});
