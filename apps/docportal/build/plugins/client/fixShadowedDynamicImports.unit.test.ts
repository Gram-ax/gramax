import { execFileSync } from "node:child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { fixShadowedDynamicImports } from "./fixShadowedDynamicImports";

const fixed = (source: string): string => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shadowed-imports-"));
	try {
		const file = path.join(dir, "chunk.js");
		fs.writeFileSync(file, source, "utf8");
		fixShadowedDynamicImports(dir);
		return fs.readFileSync(file, "utf8");
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
};

describe("fixShadowedDynamicImports", () => {
	test("unshadows the dynamic CJS import parameter so the built chunk resolves at runtime", () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shadowed-imports-exec-"));
		try {
			fs.writeFileSync(path.join(dir, "dep.js"), 'export default { layout: () => "ok" };\n', "utf8");
			fs.writeFileSync(
				path.join(dir, "entry.js"),
				'var m=(v)=>({default:v,layout:v.layout});export const load=()=>import("./dep.js").then((m)=>m(m.default));\n',
				"utf8",
			);

			fixShadowedDynamicImports(dir);

			const run = `import { load } from ${JSON.stringify(path.join(dir, "entry.js"))}; const mod = await load(); console.log(mod.layout());`;
			const output = execFileSync("bun", ["-e", run], { encoding: "utf8" }).trim();
			expect(output).toBe("ok");
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});

	test("renames the shadowed parameter with an identical-length identifier so source-map columns stay aligned", () => {
		const source =
			'var a=(p("y05gtzh4"),import("./index-y05gtzh4.js").then((m)=>m(m.default))),b=import("./bugsnag-1248gs8t.js").then((m)=>m(m.default));';

		const result = fixed(source);

		expect(result).toBe(
			'var a=(p("y05gtzh4"),import("./index-y05gtzh4.js").then(($)=>m($.default))),b=import("./bugsnag-1248gs8t.js").then(($)=>m($.default));',
		);
		expect(result.length).toBe(source.length);
	});

	test.each([
		[
			"dollar-named __toESM",
			'import("./a.js").then(($)=>$($.default))',
			'import("./a.js").then((_)=>$(_.default))',
		],
		["parenless arrow", 'import("./a.js").then(m=>m(m.default))', 'import("./a.js").then($=>m($.default))'],
		[
			"extra __toESM argument",
			'import("./a.js").then((m)=>m(m.default,1))',
			'import("./a.js").then(($)=>m($.default,1))',
		],
		[
			"single-quoted specifier",
			"import('./a.js').then((m)=>m(m.default))",
			"import('./a.js').then(($)=>m($.default))",
		],
		[
			"multi-character identifier",
			'import("./a.js").then((ab)=>ab(ab.default))',
			'import("./a.js").then(($_)=>ab($_.default))',
		],
	])("handles %s while preserving byte length", (_, source, expected) => {
		const result = fixed(source);

		expect(result).toBe(expected);
		expect(result.length).toBe(source.length);
	});

	test.each([
		["non-shadowed helper", 'import("./a.js").then((m)=>t(m.default))'],
		["method named import", 'obj.import("./a.js").then((m)=>m(m.default))'],
		["prefixed identifier", 'myimport("./a.js").then((m)=>m(m.default))'],
		["user callback without shadowing", 'import("./a.js").then((m)=>m.default)'],
	])("leaves %s untouched", (_, source) => {
		expect(fixed(source)).toBe(source);
	});

	test("walks nested directories and ignores non-js files", () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shadowed-imports-walk-"));
		try {
			const nested = path.join(dir, "nested");
			fs.mkdirSync(nested, { recursive: true });
			const jsFile = path.join(nested, "chunk.js");
			const mapFile = path.join(nested, "chunk.js.map");
			const broken = 'import("./a.js").then((m)=>m(m.default))';
			fs.writeFileSync(jsFile, broken, "utf8");
			fs.writeFileSync(mapFile, broken, "utf8");

			fixShadowedDynamicImports(dir);

			expect(fs.readFileSync(jsFile, "utf8")).toBe('import("./a.js").then(($)=>m($.default))');
			expect(fs.readFileSync(mapFile, "utf8")).toBe(broken);
		} finally {
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});
});
