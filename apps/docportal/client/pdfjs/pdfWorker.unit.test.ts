/**
 * @jest-environment node
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(__dirname, "../../../..");
const buildDir = path.join(root, "apps/docportal/build");

// The same Bun.build options and module plugins as apps/docportal/build/client.ts
const buildScript = (dir: string) => `
import replaceImportPlugin from ${JSON.stringify(path.join(buildDir, "plugins/replaceImportPlugin"))};
import { browserAssertPlugin } from ${JSON.stringify(path.join(buildDir, "plugins/client/browserAssertPlugin"))};
import { processStubPlugin } from ${JSON.stringify(path.join(buildDir, "plugins/client/processStubPlugin"))};

const result = await Bun.build({
	entrypoints: [${JSON.stringify(path.join(dir, "entry.ts"))}],
	outdir: ${JSON.stringify(path.join(dir, "assets"))},
	target: "browser",
	format: "esm",
	splitting: true,
	minify: true,
	publicPath: "./",
	naming: { chunk: "[name]-[hash].[ext]", asset: "[name]-[hash].[ext]" },
	define: {
		global: "window",
		process: JSON.stringify({ version: [], builtIn: [], env: { NODE_DEBUG: false, VITE_ENVIRONMENT: "docportal" } }),
	},
	plugins: [replaceImportPlugin(${JSON.stringify(buildDir)}), processStubPlugin(), browserAssertPlugin()],
});
if (!result.success) throw new AggregateError(result.logs, "docportal client build failed");
`;

const entry = `
import resolveFrontendModule from ${JSON.stringify(path.join(root, "app/resolveModule/frontend/docportal"))};
export const getPdfjs = resolveFrontendModule("getPdfjs");
`;

// Bun has no DOM: the browser build of pdfjs only needs these names to exist at import time
const runScript = (dir: string) => `
globalThis.window ??= globalThis;
for (const name of ["DOMMatrix", "Path2D", "ImageData"]) globalThis[name] ??= class {};
const { getPdfjs } = await import(${JSON.stringify(path.join(dir, "assets/entry.js"))});
const lib = await getPdfjs();
console.log(lib.GlobalWorkerOptions.workerSrc);
`;

const bundledWorkerSrc = (dir: string) => {
	writeFileSync(path.join(dir, "entry.ts"), entry);
	writeFileSync(path.join(dir, "build.ts"), buildScript(dir));
	writeFileSync(path.join(dir, "run.ts"), runScript(dir));
	execFileSync("bun", [path.join(dir, "build.ts")], { cwd: root, stdio: "pipe" });
	return execFileSync("bun", [path.join(dir, "run.ts")], { cwd: dir, encoding: "utf8" }).trim();
};

describe("docportal client bundle", () => {
	let dir: string;

	beforeEach(() => {
		dir = mkdtempSync(path.join(tmpdir(), "docportal-pdf-worker-"));
	});

	afterEach(() => {
		rmSync(dir, { recursive: true, force: true });
	});

	test("points the pdf.js worker at a file shipped next to its chunks", () => {
		const workerPath = fileURLToPath(bundledWorkerSrc(dir));

		expect(path.dirname(workerPath)).toBe(path.join(dir, "assets"));
		expect(existsSync(workerPath)).toBe(true);
	}, 120_000);
});
