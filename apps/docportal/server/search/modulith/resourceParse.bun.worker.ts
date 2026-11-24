import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import {
	type HandlerContext,
	handleMessage,
} from "@ext/serach/modulith/resourceParse/worker/resourceParse.base.worker";
import type {
	ResourceParseWorkerInMessage,
	ResourceParseWorkerOutMessage,
} from "@ext/serach/modulith/resourceParse/worker/types";
import { Buffer } from "buffer";

const loadPdf = async () => {
	const [{ configurePdfWorker }, { pdfToArticleItems }] = await Promise.all([
		import("./pdfWorker"),
		import("@ics/article-search-pdf-parse"),
	]);
	configurePdfWorker();
	return pdfToArticleItems;
};

let pdfParser: ReturnType<typeof loadPdf> | undefined;

const handlerContext: HandlerContext = {
	isNode: true,
	loadDocx: async () => (await import("mammoth")).default.convertToHtml,
	loadPdf: () => (pdfParser ??= loadPdf()),
	loadOffice: () => import("@ext/serach/modulith/resourceParse/worker/officeToArticleItems"),
	postMessage: (message: ResourceParseWorkerOutMessage) => {
		postMessage(message);
	},
	readFile: async (source) => {
		try {
			if (source.kind === "git") {
				const { call } = await import("@app/resolveModule/rustcall/docportal");
				return Buffer.from(await call<Buffer>("fs.read_file", { scope: source.scope, path: source.path }));
			}

			const file = Bun.file(source.path);
			if (!(await file.exists())) return;
			return Buffer.from(await file.arrayBuffer());
		} catch (error) {
			if (error instanceof LibGit2Error && error.code === GitErrorCode.FileNotFoundError) return;
			throw error;
		}
	},
};

self.onmessage = (event: MessageEvent<ResourceParseWorkerInMessage>) => {
	void handleMessage(event.data, handlerContext);
};
