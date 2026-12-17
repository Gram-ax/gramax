import { XxHash } from "@core/Hash/Hasher";
import { DEFAULT_PARSE_MEMORY_BYTES } from "@ext/serach/modulith/resourceParse/resourceParseMemory";
import { pdfToArticleItems } from "@ics/article-search-pdf-parse";
import { handleMessage } from "./resourceParse.base.worker";
import { staticResourceParsers as parsers } from "./staticResourceParsers";

jest.mock("@ics/article-search-pdf-parse", () => ({ pdfToArticleItems: jest.fn().mockResolvedValue([]) }));

describe("resource parse worker", () => {
	beforeAll(async () => await XxHash.init());

	it("initializes hashing in the worker before processing a resource", async () => {
		const init = jest.spyOn(XxHash, "init");
		const postMessage = jest.fn();

		await handleMessage(
			{
				type: "parseResourceFile",
				requestId: "request-1",
				articleId: "article-1" as never,
				title: "missing.docx",
				format: "docx",
				maxMemoryBytes: DEFAULT_PARSE_MEMORY_BYTES,
				source: { targets: [{ kind: "disk", path: "/catalog/missing.docx" }] },
			},
			{ ...parsers, readFile: jest.fn().mockResolvedValue(undefined), postMessage },
		);

		expect(init).toHaveBeenCalledTimes(1);
	});

	it("skips parsing a resource when its hash is already indexed", async () => {
		const data = Buffer.from("unchanged resource");
		const hash = String(XxHash.single(data));
		const readFile = jest.fn().mockResolvedValue(data);
		const postMessage = jest.fn();
		const loadOffice = jest.fn(parsers.loadOffice);

		await handleMessage(
			{
				type: "parseResourceFile",
				requestId: "request-1",
				articleId: "article-1" as never,
				title: "resource.docx",
				format: "docx",
				maxMemoryBytes: DEFAULT_PARSE_MEMORY_BYTES,
				knownHash: hash,
				source: { targets: [{ kind: "disk", path: "/catalog/resource.docx" }] },
			},
			{ ...parsers, readFile, postMessage, loadOffice },
		);

		expect(loadOffice).not.toHaveBeenCalled();
		expect(readFile).toHaveBeenCalledWith({ kind: "disk", path: "/catalog/resource.docx" });
		expect(postMessage).toHaveBeenCalledWith({ type: "result", requestId: "request-1", hash, items: undefined });
	});

	it("passes a Uint8Array to the PDF parser", async () => {
		const data = Buffer.from("pdf data");

		await handleMessage(
			{
				type: "parseResource",
				requestId: "request-2",
				articleId: "article-1" as never,
				title: "resource.pdf",
				format: "pdf",
				maxMemoryBytes: DEFAULT_PARSE_MEMORY_BYTES,
				data,
			},
			{ ...parsers, postMessage: jest.fn() },
		);

		expect(pdfToArticleItems).toHaveBeenCalledWith(
			"article-1",
			"resource.pdf",
			expect.any(Uint8Array),
			expect.any(Function),
		);
		expect((pdfToArticleItems as jest.Mock).mock.calls.at(-1)[2]).not.toBeInstanceOf(Buffer);
	});

	it("hands the PDF parser the file itself, not a copy of it", async () => {
		const data = Buffer.from(new ArrayBuffer(16));

		await handleMessage(
			{
				type: "parseResource",
				requestId: "request-3",
				articleId: "article-1" as never,
				title: "resource.pdf",
				format: "pdf",
				maxMemoryBytes: DEFAULT_PARSE_MEMORY_BYTES,
				data,
			},
			{ ...parsers, postMessage: jest.fn() },
		);

		expect((pdfToArticleItems as jest.Mock).mock.calls.at(-1)[2].buffer).toBe(data.buffer);
	});

	it("reports a parser failure apart from a failed read, with the content hash", async () => {
		const data = Buffer.from("not a deck");
		const postMessage = jest.fn();

		await handleMessage(
			{
				type: "parseResourceFile",
				requestId: "request-4",
				articleId: "article-1" as never,
				title: "fake.pptx",
				format: "presentation",
				maxMemoryBytes: DEFAULT_PARSE_MEMORY_BYTES,
				source: { targets: [{ kind: "disk", path: "/catalog/fake.pptx" }] },
			},
			{ ...parsers, readFile: jest.fn().mockResolvedValue(data), postMessage },
		);

		expect(postMessage).toHaveBeenLastCalledWith(
			expect.objectContaining({ type: "error", parseFailed: true, hash: String(XxHash.single(data)) }),
		);
	});

	it("does not take a failed read for a parser failure", async () => {
		const postMessage = jest.fn();

		await handleMessage(
			{
				type: "parseResourceFile",
				requestId: "request-5",
				articleId: "article-1" as never,
				title: "locked.xlsx",
				format: "spreadsheet",
				maxMemoryBytes: DEFAULT_PARSE_MEMORY_BYTES,
				source: { targets: [{ kind: "disk", path: "/catalog/locked.xlsx" }] },
			},
			{ ...parsers, readFile: jest.fn().mockRejectedValue(new Error("busy")), postMessage },
		);

		expect(postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ type: "error" }));
		expect(postMessage.mock.lastCall[0].parseFailed).toBeUndefined();
	});

	it("does not read a spreadsheet larger than the memory limit the request sets", async () => {
		const postMessage = jest.fn();

		await handleMessage(
			{
				type: "parseResource",
				requestId: "request-4",
				articleId: "article-1" as never,
				title: "small.xls",
				format: "spreadsheet",
				maxMemoryBytes: 10 * 1024 * 1024,
				data: Buffer.alloc(1024 * 1024),
			},
			{ ...parsers, postMessage },
		);

		expect(postMessage).toHaveBeenLastCalledWith({ type: "result", requestId: "request-4", items: undefined });
	});

	it("does not read a spreadsheet larger than the size limit", async () => {
		const postMessage = jest.fn();

		await handleMessage(
			{
				type: "parseResource",
				requestId: "request-3",
				articleId: "article-1" as never,
				title: "huge.xlsx",
				format: "spreadsheet",
				maxMemoryBytes: DEFAULT_PARSE_MEMORY_BYTES,
				data: Buffer.alloc(DEFAULT_PARSE_MEMORY_BYTES / 100 + 1),
			},
			{ ...parsers, postMessage },
		);

		expect(postMessage).toHaveBeenLastCalledWith({ type: "result", requestId: "request-3", items: undefined });
	});
});
