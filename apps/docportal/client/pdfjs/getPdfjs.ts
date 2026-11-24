import { createDynamicImport } from "@dynamicImports/createDynamicImport";
// Bun.build leaves `new URL("<path>", import.meta.url)` as is; the file loader ships the worker next to the chunks instead
import pdfWorkerFile from "pdfjs-dist/build/pdf.worker.min.mjs" with { type: "file" };

const pdfjs = createDynamicImport<typeof import("pdfjs-dist")>({
	importFunction: async () => {
		return await import("pdfjs-dist");
	},
	skipPreload: true,
});

export const getPdfjs = async () => {
	const lib = await pdfjs();
	lib.GlobalWorkerOptions.workerSrc = new URL(pdfWorkerFile, import.meta.url).toString();
	return lib;
};
