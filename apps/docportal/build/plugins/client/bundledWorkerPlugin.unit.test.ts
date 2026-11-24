/**
 * @jest-environment node
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(__dirname, "../../../../..");
const buildDir = path.join(root, "apps/docportal/build");
const excelRenderer = path.join(
	root,
	"core/extensions/markdown/elements/file/edit/components/Preview/Views/ExcelRenderer",
);
const workbook = path.join(root, "core/extensions/serach/modulith/resourceParse/worker/fixtures/tarify.xlsx");

// The Bun.build options of apps/docportal/build/client.ts that decide where chunks and workers land
const buildScript = (dir: string) => `
import { bundledWorkerPlugin, bundleWorkers } from ${JSON.stringify(path.join(buildDir, "plugins/client/bundledWorkerPlugin"))};

const workers = await bundleWorkers([${JSON.stringify(path.join(excelRenderer, "excelParse.worker.ts"))}], ${JSON.stringify(path.join(dir, "assets"))});
const result = await Bun.build({
	entrypoints: [${JSON.stringify(path.join(dir, "entry.ts"))}],
	outdir: ${JSON.stringify(path.join(dir, "assets"))},
	target: "browser",
	format: "esm",
	splitting: true,
	minify: true,
	publicPath: "./",
	naming: { chunk: "[name]-[hash].[ext]", asset: "[name]-[hash].[ext]" },
	plugins: [bundledWorkerPlugin(/\\/ExcelRenderer\\/createExcelWorker\\.ts$/, workers)],
});
if (!result.success) throw new AggregateError(result.logs, "docportal client build failed");
`;

const entry = `export { default as createExcelWorker } from ${JSON.stringify(path.join(excelRenderer, "createExcelWorker"))};`;

const runScript = (dir: string) => `
const { createExcelWorker } = await import(${JSON.stringify(path.join(dir, "assets/entry.js"))});
const buffer = (await Bun.file(${JSON.stringify(workbook)}).arrayBuffer());
const worker = createExcelWorker();
const response = await new Promise((resolve, reject) => {
	worker.onmessage = (event) => resolve(event.data);
	worker.onerror = (event) => reject(new Error(event.message ?? "worker failed to load"));
	worker.postMessage({ buffer }, [buffer]);
});
worker.terminate();
console.log(JSON.stringify({ ok: response.ok, error: response.error, sheetNames: response.sheetNames, rows: response.data?.length }));
`;

const parseWithBundledWorker = (dir: string) => {
	writeFileSync(path.join(dir, "entry.ts"), entry);
	writeFileSync(path.join(dir, "build.ts"), buildScript(dir));
	writeFileSync(path.join(dir, "run.ts"), runScript(dir));
	execFileSync("bun", [path.join(dir, "build.ts")], { cwd: root, stdio: "pipe", timeout: 90_000 });
	return JSON.parse(
		execFileSync("bun", [path.join(dir, "run.ts")], { cwd: dir, encoding: "utf8", timeout: 30_000 }).trim(),
	);
};

describe("docportal client bundle", () => {
	let dir: string;

	beforeEach(() => {
		dir = mkdtempSync(path.join(tmpdir(), "docportal-excel-worker-"));
	});

	afterEach(() => {
		rmSync(dir, { recursive: true, force: true });
	});

	test("ships the Excel preview worker next to its chunks, and the worker reads a workbook", () => {
		const response = parseWithBundledWorker(dir);

		expect(response.ok).toBe(true);
		expect(response.sheetNames.length).toBeGreaterThan(0);
		expect(response.rows).toBeGreaterThan(0);
	}, 120_000);
});
