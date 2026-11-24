/** @jest-environment node */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

interface BuildResult {
	success: boolean;
	css: Record<string, string>;
}

const fontUrl = /\.\/font-[a-f0-9]{16}\.[a-z0-9]+/;

function build(dir: string, entries = ["index.js"], withPlugin = true, production = true): BuildResult {
	const plugin = path.join(__dirname, "externalizeFonts.ts");
	const define = {
		global: "window",
		...(production ? { "process.env.NODE_ENV": JSON.stringify("production") } : {}),
		process: JSON.stringify({
			version: [],
			builtIn: [],
			env: {
				NODE_DEBUG: false,
				VITE_ENVIRONMENT: "docportal",
				...(production ? { NODE_ENV: "production" } : {}),
			},
		}),
	};
	const script = `
		import { externalizeFontsPlugin } from ${JSON.stringify(plugin)};
		const result = await Bun.build({
			entrypoints: ${JSON.stringify(entries.map((entry) => path.join(dir, entry)))},
			outdir: ${JSON.stringify(path.join(dir, withPlugin ? "out" : "baseline"))},
			target: "browser",
			format: "esm",
			splitting: true,
			minify: true,
			publicPath: "./",
			define: ${JSON.stringify(define)},
			plugins: ${withPlugin ? `[externalizeFontsPlugin({development: ${!production}})]` : "[]"},
		});
		const css = {};
		for (const output of result.outputs) {
			if (output.path.endsWith(".css")) css[output.path.split("/").pop()] = await output.text();
		}
		console.log(JSON.stringify({success: result.success, css}));
	`;
	return JSON.parse(execFileSync("bun", ["-e", script], { encoding: "utf8", stdio: "pipe", timeout: 30_000 }));
}

function outputFontBytes(dir: string, result: BuildResult) {
	const css = result.css["index.css"];
	const data = css.match(/data:[^;,]+;base64,([A-Za-z0-9+/=]+)/);
	if (data) return Buffer.from(data[1], "base64");
	return fs.readFileSync(path.join(dir, "out", css.match(fontUrl)[0]));
}

describe("docportal font assets", () => {
	let dir: string;
	const bytes = Buffer.from([0, 1, 2, 253, 254, 255]);
	const base64 = bytes.toString("base64");

	beforeEach(() => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), "docportal-font-assets-"));
		fs.writeFileSync(path.join(dir, "index.js"), 'import "./index.css";');
	});

	afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

	test.each([
		["font/woff2", "woff2"],
		["font/woff", "woff"],
		["font/ttf", "ttf"],
		["font/otf", "otf"],
		["application/vnd.ms-fontobject", "eot"],
		["application/octet-stream", "ttf"],
		["image/svg+xml", "svg"],
	])("externalizes embedded %s as .%s before CSS is bundled", (mimeType, extension) => {
		const source = `@font-face{font-family:test;src:url(data:${mimeType};base64,${base64})}`;
		fs.writeFileSync(path.join(dir, "index.css"), source);

		const result = build(dir);

		expect(result.success).toBe(true);
		const css = result.css["index.css"];
		const font = css.match(fontUrl)[0];
		expect(font).toMatch(new RegExp(`^\\./font-[a-f0-9]{16}\\.${extension}$`));
		expect(css).not.toContain("base64");
		expect(fs.readFileSync(path.join(dir, "out", font))).toEqual(bytes);
		expect(fs.readFileSync(path.join(dir, "index.css"), "utf8")).toBe(source);
		expect(fs.readFileSync(path.join(dir, "out/index.css"), "utf8")).toBe(css);

		for (const basePath of ["/", "/resources/", "/nested/docs/"]) {
			const cssUrl = new URL(`${basePath}assets/index.css`, "https://portal.example");
			expect(new URL(font, cssUrl).pathname).toBe(`${basePath}assets/${font.slice(2)}`);
		}
	});

	test.each(["woff2", "woff", "ttf", "otf", "eot", "svg"])(
		"copies local .%s fonts relative to imported CSS and preserves URL suffixes",
		(extension) => {
			fs.mkdirSync(path.join(dir, "nested/fonts"), { recursive: true });
			fs.writeFileSync(path.join(dir, `nested/fonts/test font.${extension}`), bytes);
			const source = `@font-face{font-family:test;src:url("./fonts/test%20font.${extension}?v=1#face")}`;
			fs.writeFileSync(path.join(dir, "nested/theme.css"), source);
			fs.writeFileSync(path.join(dir, "index.css"), '@import "./nested/theme.css";');

			const result = build(dir);

			expect(result.success).toBe(true);
			const css = result.css["index.css"];
			const font = css.match(fontUrl)[0];
			expect(font).toMatch(new RegExp(`\\.${extension}$`));
			expect(css).toContain(`${font}?v=1#face`);
			expect(css).not.toContain("base64");
			expect(fs.readFileSync(path.join(dir, "out", font))).toEqual(bytes);
			expect(fs.readFileSync(path.join(dir, "nested/theme.css"), "utf8")).toBe(source);
		},
	);

	test("deduplicates local and embedded fonts across entries and keeps URLs stable on rebuild", () => {
		fs.writeFileSync(path.join(dir, "test.woff2"), bytes);
		fs.writeFileSync(path.join(dir, "index.css"), "@font-face{font-family:test;src:url(./test.woff2)}");
		fs.writeFileSync(
			path.join(dir, "Admin.css"),
			`@font-face{font-family:test;src:url("data:font/woff2;base64,${base64}")}`,
		);
		fs.writeFileSync(path.join(dir, "Admin.js"), 'import "./Admin.css";');

		const first = build(dir, ["index.js", "Admin.js"]);
		const second = build(dir, ["index.js", "Admin.js"]);

		expect(first.success).toBe(true);
		expect(second.success).toBe(true);
		expect(first.css["index.css"].match(fontUrl)[0]).toBe(first.css["Admin.css"].match(fontUrl)[0]);
		expect(second.css).toEqual(first.css);
		expect(fs.readdirSync(path.join(dir, "out")).filter((file) => file.endsWith(".woff2"))).toHaveLength(1);
	});

	test("changes the font URL when its contents change", () => {
		fs.writeFileSync(path.join(dir, "test.woff2"), bytes);
		fs.writeFileSync(path.join(dir, "index.css"), "@font-face{font-family:test;src:url(./test.woff2)}");
		const first = build(dir);

		fs.writeFileSync(path.join(dir, "test.woff2"), Buffer.from([1, 2, 3]));
		const second = build(dir);

		expect(first.success).toBe(true);
		expect(second.success).toBe(true);
		expect(second.css["index.css"].match(fontUrl)[0]).not.toBe(first.css["index.css"].match(fontUrl)[0]);
	});

	test("handles a BOM in source stylesheets and leaves unrelated CSS to Bun", () => {
		fs.writeFileSync(
			path.join(dir, "fonts.css"),
			`\uFEFF@font-face{font-family:test;src:url(data:font/woff2;base64,${base64})}`,
		);
		fs.writeFileSync(path.join(dir, "index.css"), '\uFEFF@import "./fonts.css";body{color:red}');

		const result = build(dir);

		expect(result.success).toBe(true);
		expect(result.css["index.css"]).toMatch(fontUrl);
		expect(result.css["index.css"]).toContain("color:red");
	});

	test("preserves SVG font fragments, embedded images and external font URLs", () => {
		const source = `@font-face{font-family:test;src:url('data:image/svg+xml;base64,${base64}#font')}
			@font-face{font-family:remote;src:url("https://cdn.example/font.woff2")}
			body{background:url(data:image/svg+xml;base64,${base64})}`;
		fs.writeFileSync(path.join(dir, "index.css"), source);

		const result = build(dir);

		expect(result.success).toBe(true);
		const css = result.css["index.css"];
		expect(css).toMatch(/\.\/font-[a-f0-9]{16}\.svg#font/);
		expect(css).toContain(`data:image/svg+xml;base64,${base64}`);
		expect(css).toContain("https://cdn.example/font.woff2");
		expect(fs.readFileSync(path.join(dir, "index.css"), "utf8")).toBe(source);
	});

	test("fails the build when a referenced local font is missing", () => {
		const source = '@font-face{font-family:test;src:url("./missing.woff2")}';
		fs.writeFileSync(path.join(dir, "index.css"), source);

		expect(() => build(dir)).toThrow(/missing\.woff2/);
		expect(fs.readFileSync(path.join(dir, "index.css"), "utf8")).toBe(source);
	});

	test.each([
		'/* @font-face{font-family:old;src:url("missing.woff2")} */ body{color:red}',
		'@font-face{font-family:test;/* src:url("missing.woff2"); */src:url("test.woff2")}',
		'@font-face{font-family:test;src:/* url("missing.woff2") */url("test.woff2")}',
	])("does not load fonts mentioned in CSS comments: %s", (source) => {
		fs.writeFileSync(path.join(dir, "test.woff2"), bytes);
		fs.writeFileSync(path.join(dir, "index.css"), source);

		const result = build(dir);

		expect(result.success).toBe(true);
		expect(result.css["index.css"]).not.toContain("missing.woff2");
		expect(fs.readFileSync(path.join(dir, "index.css"), "utf8")).toBe(source);
	});

	test.each([
		String.raw`url(test\ font.woff2)`,
		String.raw`url("test\ font.woff2")`,
		String.raw`url('test\ font.woff2')`,
		String.raw`url(test\20 font.woff2)`,
		String.raw`url("test\000020font.woff2")`,
		String.raw`url("test\ font.wo\66 f2")`,
		String.raw`url(test\20 font.woff2?v=1#face)`,
	])("decodes CSS escapes before resolving a font: %s", (url) => {
		fs.writeFileSync(path.join(dir, "test font.woff2"), bytes);
		const source = `@font-face{font-family:test;src:${url}}`;
		fs.writeFileSync(path.join(dir, "index.css"), source);

		const result = build(dir);

		expect(result.success).toBe(true);
		const css = result.css["index.css"];
		const font = css.match(fontUrl)[0];
		expect(css).not.toContain("base64");
		expect(fs.readFileSync(path.join(dir, "out", font))).toEqual(bytes);
		if (url.includes("?v=1#face")) expect(css).toContain(`${font}?v=1#face`);
		expect(fs.readFileSync(path.join(dir, "index.css"), "utf8")).toBe(source);
	});

	test.each([
		'@FONT-FACE{font-family:test;SRC:URL("test.woff2")}',
		'@font-face{font-family:"test}font";/* } */src:url("test.woff2")}',
		'@font-face{font-family:test;src:local("url(missing.woff2)"),url("test.woff2")}',
	])("recognizes active font URLs using CSS syntax: %s", (source) => {
		fs.writeFileSync(path.join(dir, "test.woff2"), bytes);
		fs.writeFileSync(path.join(dir, "index.css"), source);

		const result = build(dir);

		expect(result.success).toBe(true);
		expect(result.css["index.css"]).toMatch(fontUrl);
		expect(result.css["index.css"]).not.toContain("base64");
		expect(fs.readFileSync(path.join(dir, "index.css"), "utf8")).toBe(source);
	});

	test.each([
		["font-package", {}],
		["@scope/font-package", {}],
		["font-package", { exports: { "./font.woff2": "./actual.woff2" } }],
		[
			"font-package",
			{
				exports: {
					"./font.woff2": {
						browser: "./actual.woff2",
						bun: "./other.woff2",
						default: "./other.woff2",
					},
				},
			},
		],
		["font-package", { exports: { "./font.woff2": { import: "./actual.woff2", default: "./other.woff2" } } }],
		["font-package", { browser: { "./font.woff2": "./actual.woff2" } }],
	])("resolves npm font %s with package metadata %j like Bun", (name, metadata) => {
		const pkg = path.join(dir, "node_modules", name);
		fs.mkdirSync(pkg, { recursive: true });
		fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name, ...metadata }));
		fs.writeFileSync(path.join(pkg, "font.woff2"), "direct-font");
		fs.writeFileSync(path.join(pkg, "actual.woff2"), "mapped-font");
		fs.writeFileSync(path.join(pkg, "other.woff2"), "wrong-font");
		fs.writeFileSync(path.join(dir, "index.css"), `@font-face{font-family:test;src:url("${name}/font.woff2")}`);

		const baseline = build(dir, ["index.js"], false);
		const result = build(dir);

		expect(baseline.success).toBe(true);
		expect(result.success).toBe(true);
		expect(result.css["index.css"]).not.toContain("base64");
		expect(outputFontBytes(dir, result)).toEqual(outputFontBytes(dir, baseline));
	});

	test("prefers an existing local font over an npm package with the same name", () => {
		for (const location of ["font-package", "node_modules/font-package"]) {
			fs.mkdirSync(path.join(dir, location), { recursive: true });
			fs.writeFileSync(path.join(dir, location, "font.woff2"), location);
		}
		fs.writeFileSync(
			path.join(dir, "index.css"),
			'@font-face{font-family:test;src:url("font-package/font.woff2")}',
		);

		const baseline = build(dir, ["index.js"], false);
		const result = build(dir);

		expect(outputFontBytes(dir, baseline).toString()).toBe("font-package");
		expect(outputFontBytes(dir, result)).toEqual(outputFontBytes(dir, baseline));
	});

	test.each([false, true])("matches actual portal exports conditions with production=%s", (production) => {
		const pkg = path.join(dir, "node_modules/font-package");
		fs.mkdirSync(pkg, { recursive: true });
		fs.writeFileSync(
			path.join(pkg, "package.json"),
			JSON.stringify({
				name: "font-package",
				exports: {
					"./font.woff2": {
						production: "./production.woff2",
						development: "./development.woff2",
						browser: "./browser.woff2",
						default: "./default.woff2",
					},
				},
			}),
		);
		for (const name of ["production", "development", "browser", "default"]) {
			fs.writeFileSync(path.join(pkg, `${name}.woff2`), `${name}-font`);
		}
		fs.writeFileSync(
			path.join(dir, "index.css"),
			'@font-face{font-family:test;src:url("font-package/font.woff2")}',
		);

		const baseline = build(dir, ["index.js"], false, production);
		const result = build(dir, ["index.js"], true, production);

		expect(outputFontBytes(dir, baseline).toString()).toBe(production ? "browser-font" : "development-font");
		expect(outputFontBytes(dir, result)).toEqual(outputFontBytes(dir, baseline));
	});

	test.each(["percent%.woff2", "font%20name.woff2", "font%E0%A4%A.woff2"])(
		"preserves a literal percent in an existing filename: %s",
		(file) => {
			fs.writeFileSync(path.join(dir, file), bytes);
			fs.writeFileSync(path.join(dir, "index.css"), `@font-face{font-family:test;src:url("${file}")}`);

			const baseline = build(dir, ["index.js"], false);
			const result = build(dir);

			expect(baseline.success).toBe(true);
			expect(result.success).toBe(true);
			expect(outputFontBytes(dir, result)).toEqual(bytes);
			expect(outputFontBytes(dir, result)).toEqual(outputFontBytes(dir, baseline));
		},
	);

	test.each(["font%20name.woff2", "./font%20name.woff2"])(
		"preserves the raw filename when a different decoded filename also exists: %s",
		(url) => {
			fs.writeFileSync(path.join(dir, "font%20name.woff2"), "wanted-font");
			fs.writeFileSync(path.join(dir, "font name.woff2"), "different-font");
			fs.writeFileSync(path.join(dir, "index.css"), `@font-face{font-family:test;src:url("${url}")}`);

			const baseline = build(dir, ["index.js"], false);
			const result = build(dir);

			expect(outputFontBytes(dir, baseline).toString()).toBe("wanted-font");
			expect(outputFontBytes(dir, result)).toEqual(outputFontBytes(dir, baseline));
		},
	);
});
