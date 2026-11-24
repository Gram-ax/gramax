import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";

export function configurePdfWorker(): void {
	// `build/server.ts` copies the worker next to the bundle: a deployed `dist` has no node_modules to resolve it from.
	const builtWorker = resolve(process.cwd(), "dist/pdf.worker.mjs");
	GlobalWorkerOptions.workerSrc = existsSync(builtWorker)
		? builtWorker
		: Bun.resolveSync("pdfjs-dist/legacy/build/pdf.worker.mjs", process.cwd());
}
