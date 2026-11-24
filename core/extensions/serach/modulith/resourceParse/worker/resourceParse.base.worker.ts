import type { ResourceReadTarget } from "@core/FileProvider/ResourceReadSource";
import { XxHash } from "@core/Hash/Hasher";
import SearchArticleContentParserHTML from "@ext/serach/modulith/parsing/SearchArticleContentParserHTML";
import type {
	ResourceParseParseResourceFileInMessage,
	ResourceParseParseResourceInMessage,
	ResourceParseWorkerInMessage,
	ResourceParseWorkerOutMessage,
} from "@ext/serach/modulith/resourceParse/worker/types";
import { createSimpleError } from "@ext/serach/modulith/utils/SimpleError";
import type { ArticleId, ArticleItems } from "@ics/article-search/article";
import type { pdfToArticleItems } from "@ics/article-search-pdf-parse";
import { AggregateProgress } from "@ics/article-search-utils";
import { DOMParser } from "@xmldom/xmldom";
import assert from "assert";
import type { Buffer } from "buffer";
import type mammoth from "mammoth";
import type { TypedArray } from "pdfjs-dist/types/src/display/api";
import type { presentationToArticleItems, spreadsheetToArticleItems } from "./officeToArticleItems";

type Awaitable<T> = T | Promise<T>;

export interface HandlerContext {
	isNode: boolean;
	postMessage: (message: ResourceParseWorkerOutMessage) => void;
	readFile?: (source: ResourceReadTarget) => Promise<Buffer | undefined>;
	loadDocx: () => Awaitable<typeof mammoth.convertToHtml>;
	loadPdf: () => Awaitable<typeof pdfToArticleItems>;
	loadOffice: () => Awaitable<{
		presentationToArticleItems: typeof presentationToArticleItems;
		spreadsheetToArticleItems: typeof spreadsheetToArticleItems;
	}>;
}

const domParser = new DOMParser();

let hashInit: Promise<void> | undefined;

export async function handleMessage(msg: ResourceParseWorkerInMessage, ctx: HandlerContext): Promise<void> {
	try {
		if (!hashInit) hashInit = XxHash.init();
		await hashInit;
		const type = msg.type;
		switch (type) {
			case "parseResource":
				return await handleParseResourceReportingFailure(msg, ctx);
			case "parseResourceFile":
				return await handleParseResourceFile(msg, ctx);
			default:
				console.error(`Unexpected message type: ${type}`, msg);
		}
	} catch (err) {
		const error = err instanceof Error ? err : new Error(err);
		ctx.postMessage({ type: "error", requestId: msg.requestId, error: createSimpleError(error) });
	}
}

async function handleParseResourceFile(
	{ requestId, source, articleId, title, format, knownHash }: ResourceParseParseResourceFileInMessage,
	ctx: HandlerContext,
): Promise<void> {
	assert(ctx.readFile, "Resource file reading is not supported in this worker");

	let data: Buffer | undefined;
	for (const target of source.targets) {
		data = await ctx.readFile(target);
		if (data) break;
	}
	if (!data) {
		ctx.postMessage({ type: "result", requestId, items: undefined });
		return;
	}

	const hash = XxHash.single(data);
	if (Number(knownHash) === hash) {
		ctx.postMessage({ type: "result", requestId, hash: String(hash), items: undefined });
		return;
	}

	await handleParseResourceReportingFailure(
		{ type: "parseResource", requestId, format, data, articleId, title },
		ctx,
		String(hash),
	);
}

// A failure of the parser itself is told apart from a failed read, and carries the content hash,
// so the caller can keep the file name-only until it changes without reading the file again.
async function handleParseResourceReportingFailure(
	msg: ResourceParseParseResourceInMessage,
	ctx: HandlerContext,
	hash?: string,
): Promise<void> {
	try {
		await handleParseResource(msg, ctx, hash);
	} catch (err) {
		const error = err instanceof Error ? err : new Error(String(err));
		ctx.postMessage({
			type: "error",
			requestId: msg.requestId,
			error: createSimpleError(error),
			parseFailed: true,
			hash,
		});
	}
}

async function handleParseResource(
	{ requestId, format, data, articleId, title }: ResourceParseParseResourceInMessage,
	ctx: HandlerContext,
	hash?: string,
): Promise<void> {
	const { postMessage } = ctx;
	const progress = (p: number) => postMessage({ type: "progress", requestId, progress: p });
	if (format === "docx") {
		const convertToHtml = await ctx.loadDocx();
		const { value: html } = await convertToHtml(
			ctx.isNode ? { buffer: data } : { arrayBuffer: data.buffer as ArrayBuffer },
		);
		progress(0.5);
		const items = await parseHtmlToArticleItems(articleId, title, html);
		progress(1);
		postMessage({ type: "result", requestId, items, hash });
		return;
	}
	if (format === "pdf") {
		const pdfToArticleItems = await ctx.loadPdf();
		const aggProgress = new AggregateProgress({
			progress: {
				weights: [95, 5],
			},
			onChange: (p) => progress(p),
		});

		// A view, not a copy: pdf.js takes over the buffer, and the file is not needed here after hashing
		const pdfData = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
		const items = await pdfToArticleItems(
			articleId,
			title,
			pdfData as unknown as TypedArray,
			aggProgress.getProgressCallback(0),
		);
		aggProgress.setProgress(1, 1);
		postMessage({ type: "result", requestId, items, hash });
		return;
	}

	if (format === "spreadsheet" || format === "presentation") {
		const { spreadsheetToArticleItems, presentationToArticleItems } = await ctx.loadOffice();
		const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
		const parse = format === "spreadsheet" ? spreadsheetToArticleItems : presentationToArticleItems;
		const items = await parse(articleId, title, bytes);
		progress(1);
		postMessage({ type: "result", requestId, items, hash });
		return;
	}

	postMessage({ type: "error", requestId, error: createSimpleError(new Error(`Unknown format: ${format}`)) });
}

async function parseHtmlToArticleItems(
	articleId: ArticleId,
	title: string,
	html: string,
): Promise<ArticleItems<never> | undefined> {
	const root = parseXml(html);
	if (!root?.childNodes) return;
	return await new SearchArticleContentParserHTML(articleId, title, root.childNodes).parse();
}

function parseXml(xml: string): Node | undefined {
	return domParser.parseFromString(`<root>${xml}</root>`, "text/xml")?.firstChild as unknown as Node;
}
