jest.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({ GlobalWorkerOptions: {} }));

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";
import { configurePdfWorker } from "./pdfWorker";

describe("docportal PDF worker", () => {
	afterEach(() => jest.restoreAllMocks());

	it("resolves pdfjs worker from the installed package", () => {
		Object.assign(global, {
			Bun: {
				resolveSync: jest.fn().mockReturnValue("/app/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"),
			},
		});

		configurePdfWorker();

		expect(Bun.resolveSync).toHaveBeenCalledWith("pdfjs-dist/legacy/build/pdf.worker.mjs", process.cwd());
		expect(GlobalWorkerOptions.workerSrc).toMatch(/^\//);
		expect(GlobalWorkerOptions.workerSrc).toContain("pdfjs-dist/legacy/build/pdf.worker.mjs");
	});

	it("prefers the worker the build put into dist: a deployed dist has no node_modules", () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), "pdf-worker-"));
		fs.mkdirSync(path.join(root, "dist"));
		fs.writeFileSync(path.join(root, "dist/pdf.worker.mjs"), "");
		jest.spyOn(process, "cwd").mockReturnValue(root);
		Object.assign(global, { Bun: { resolveSync: jest.fn() } });

		configurePdfWorker();

		expect(Bun.resolveSync).not.toHaveBeenCalled();
		expect(GlobalWorkerOptions.workerSrc).toBe(path.join(root, "dist/pdf.worker.mjs"));
		fs.rmSync(root, { recursive: true });
	});
});
