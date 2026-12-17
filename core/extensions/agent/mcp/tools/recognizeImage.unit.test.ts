import type { AgentMode } from "../../core/agentMode";

let mockMode: AgentMode = "full";
jest.mock("../../core/agentMode", () => ({ getAgentMode: () => mockMode }));

import { initBackendModules } from "@app/resolveModule/backend";
import { agentConfig } from "../../core/agentConfig";
import type { AgentAttachmentInput } from "../../core/attachmentStore";
import type { AgentLlmEndpoint } from "../../llm/agentLlmEndpoint";
import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";
import { FileConverter } from "../parser";
import { LinkAdapter } from "../parser/adapters/linkAdapter";
import { AgentFileHandler } from "../parser/agentFileHandler";
import { DrawioReader } from "../parser/drawioReader";
import type { ToolExecutionContext } from "../tool";
import { runRecognizeImage } from "./recognizeImage";

const ATTACHMENT_NAMES = ["download.bin", "shot.png", "big.png", "a.png", "Отчёт.pdf", "b.pdf"];
const attachment = (name: string) => `@attachments/a${ATTACHMENT_NAMES.indexOf(name) + 1}`;
const attachmentHandles = () => {
	const handles = new AgentFileHandler();
	for (const name of ATTACHMENT_NAMES)
		handles.attach({ originalFilename: name, storagePath: name, size: 0, mime: "" });
	return handles;
};
const savedAttachment = (index: number) => `@attachments/a${ATTACHMENT_NAMES.length + 1 + index}`;
const SAVED_ATTACHMENT = savedAttachment(0);

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0];
const GIF = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61];
const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
const PDF = [...Buffer.from("%PDF-1.7")];

const IMAGE_RECOGNITION_MODEL = {
	model: "3",
	modelType: "anthropic",
	modelName: "vision",
	protocol: "anthropic-messages",
} as const;

const ENDPOINT: AgentLlmEndpoint = {
	kind: "enterprise",
	url: "https://enterprise.example.com",
	audioUrl: "https://example.test/ai-agent/audio",
	token: "t",
	model: "0",
	modelType: "openai",
	modelName: "gpt",
	protocol: "openai-completions",
	reasoningEffort: "high",
	imageRecognitionModel: IMAGE_RECOGNITION_MODEL,
};

const createContext = (options: {
	files: Record<string, number[] | Uint8Array>;
	input: unknown;
	endpoint?: AgentLlmEndpoint;
	signal?: AbortSignal;
}) => {
	const imageClient = {
		adapter: { id: "image-adapter" },
		mapper: { buildImageRequestBody: jest.fn(() => ({ body: { built: true } })) },
		chat: { streamIteration: jest.fn(async () => ({ content: "a cat" })) },
	};
	const getLlmClient = jest.fn(() => imageClient);
	const handles = attachmentHandles();
	const put = jest.fn(async (_sessionId: string, inputs: AgentAttachmentInput[]) =>
		inputs.map(({ name, size, mime }) => ({
			originalFilename: name,
			storagePath: name,
			size,
			mime,
		})),
	);
	const context = {
		input: options.input,
		app: {
			agentManager: {
				sessions: { fileHandles: () => handles },
				attachments: {
					put,
					read: jest.fn(async (_sessionId: string, name: string) =>
						options.files[name] ? { filename: name, bytes: Uint8Array.from(options.files[name]) } : null,
					),
				},
				getLlmClient,
			},
		},
		sessionId: "sess-1",
		llmClient: { adapter: { endpoint: options.endpoint ?? ENDPOINT } },
		signal: options.signal,
	} as unknown as ToolExecutionContext;
	return { context, imageClient, getLlmClient, put };
};

beforeAll(async () => {
	await initBackendModules();
});

describe("runRecognizeImage", () => {
	beforeEach(() => {
		mockMode = "full";
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	it.each([
		["png", PNG, "image/png"],
		["jpeg", JPEG, "image/jpeg"],
		["gif", GIF, "image/gif"],
		["webp", WEBP, "image/webp"],
	])("detects %s by its signature, not by the file name", async (_name, bytes, mime) => {
		const { context, imageClient } = createContext({
			files: { "download.bin": bytes },
			input: { attachmentItemPaths: [attachment("download.bin")], prompt: "what is it" },
		});

		const result = await runRecognizeImage(context);

		expect(result).toMatchObject({
			ok: true,
			data: { attachmentItemPath: SAVED_ATTACHMENT, text: "a cat" },
		});
		expect(imageClient.mapper.buildImageRequestBody).toHaveBeenCalledWith(imageClient.adapter, "what is it", [
			{ mime, base64: Buffer.from(Uint8Array.from(bytes)).toString("base64") },
		]);
	});

	it("rejects a file that is not a supported image even when it is named like one", async () => {
		const { context, getLlmClient } = createContext({
			files: { "shot.png": [...Buffer.from("plain text")] },
			input: { attachmentItemPaths: [attachment("shot.png")], prompt: "what is it" },
		});

		const result = await runRecognizeImage(context);

		expect(result.ok).toBe(false);
		expect(result.error).toContain("unsupported image type: shot.png");
		expect(getLlmClient).not.toHaveBeenCalled();
	});

	it("does not render or recognize a vector-only draw.io diagram", async () => {
		const svg = [...Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" content="&lt;mxfile/&gt;" />')];
		const render = jest.spyOn(FileConverter, "renderSvg").mockResolvedValue(Uint8Array.from(PNG));
		const { context, imageClient, getLlmClient } = createContext({
			files: { "download.bin": svg },
			input: { attachmentItemPaths: [attachment("download.bin")], prompt: "read the labels" },
		});

		const result = await runRecognizeImage(context);

		expect(result).toMatchObject({ ok: false });
		expect(result.error).toContain("has no embedded images");
		expect(render).not.toHaveBeenCalled();
		expect(imageClient.mapper.buildImageRequestBody).not.toHaveBeenCalled();
		expect(getLlmClient).not.toHaveBeenCalled();
	});

	it("renders a vector-only draw.io diagram only in explicit visual-fallback mode", async () => {
		const svg = [...Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" content="&lt;mxfile/&gt;" />')];
		const render = jest.spyOn(FileConverter, "renderSvg").mockResolvedValue(Uint8Array.from(PNG));
		const { context, imageClient } = createContext({
			files: { "download.bin": svg },
			input: {
				attachmentItemPaths: [attachment("download.bin")],
				prompt: "read text converted to curves",
				mode: "visual-fallback",
			},
		});

		const result = await runRecognizeImage(context);

		expect(result).toMatchObject({ ok: true, data: { text: "a cat" } });
		expect(render).toHaveBeenCalledWith(Uint8Array.from(svg));
		expect(imageClient.mapper.buildImageRequestBody).toHaveBeenCalled();
	});

	it("extracts only a data URI image from draw.io", async () => {
		const dataUri = `data:image/png,${Buffer.from(PNG).toString("base64")}`;
		const mxfile = `<mxfile><diagram><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="image" parent="1" vertex="1" style="shape=image;image=${dataUri};"/></root></mxGraphModel></diagram></mxfile>`;
		const escaped = mxfile
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;");
		const svg = [
			...Buffer.from(
				`<svg xmlns="http://www.w3.org/2000/svg" content="${escaped}"><rect width="100" height="100"/></svg>`,
			),
		];
		const render = jest.spyOn(FileConverter, "renderSvg");
		const { context, imageClient } = createContext({
			files: { "download.bin": svg },
			input: { attachmentItemPaths: [attachment("download.bin")], prompt: "describe embedded image" },
		});

		const result = await runRecognizeImage(context);

		expect(result).toMatchObject({ ok: true, data: { text: "a cat" } });
		expect(render).not.toHaveBeenCalled();
		expect(imageClient.mapper.buildImageRequestBody).toHaveBeenCalledWith(
			imageClient.adapter,
			"describe embedded image",
			[{ mime: "image/png", base64: Buffer.from(PNG).toString("base64") }],
		);
	});

	it("renders the whole draw.io diagram in visual-fallback mode even when it has an embedded image", async () => {
		const dataUri = `data:image/png,${Buffer.from(PNG).toString("base64")}`;
		const mxfile = `<mxfile><diagram><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="image" parent="1" vertex="1" style="shape=image;image=${dataUri};"/></root></mxGraphModel></diagram></mxfile>`;
		const escaped = mxfile
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;");
		const svg = [
			...Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" content="${escaped}"><path d="M0 0h10"/></svg>`),
		];
		const render = jest.spyOn(FileConverter, "renderSvg").mockResolvedValue(Uint8Array.from(PNG));
		const { context, imageClient } = createContext({
			files: { "download.bin": svg },
			input: {
				attachmentItemPaths: [attachment("download.bin")],
				prompt: "read text converted to curves",
				mode: "visual-fallback",
			},
		});

		const result = await runRecognizeImage(context);

		expect(result).toMatchObject({ ok: true, data: { text: "a cat" } });
		expect(render).toHaveBeenCalledWith(Uint8Array.from(svg));
		expect(imageClient.mapper.buildImageRequestBody).toHaveBeenCalledWith(
			imageClient.adapter,
			"read text converted to curves",
			[{ mime: "image/png", base64: Buffer.from(PNG).toString("base64") }],
		);
	});

	it("rejects an image above the image size limit", async () => {
		const bytes = new Uint8Array(agentConfig.maxImageAttachmentBytes + 1);
		bytes.set(PNG);
		const { context, getLlmClient } = createContext({
			files: { "big.png": bytes },
			input: { attachmentItemPaths: [attachment("big.png")], prompt: "what is it" },
		});

		const result = await runRecognizeImage(context);

		expect(result.ok).toBe(false);
		expect(result.error).toContain(`image exceeds ${agentConfig.maxImageAttachmentMb} MB: big.png`);
		expect(getLlmClient).not.toHaveBeenCalled();
	});

	it.each([
		["missing", undefined],
		["blank", "  "],
		["not a string", 42],
	])("rejects a %s prompt", async (_name, prompt) => {
		const { context, getLlmClient } = createContext({
			files: { "a.png": PNG },
			input: { attachmentItemPaths: [attachment("a.png")], prompt },
		});

		const result = await runRecognizeImage(context);

		expect(result.ok).toBe(false);
		expect(result.error).toContain("prompt is required");
		expect(getLlmClient).not.toHaveBeenCalled();
	});

	it("rejects an empty list of images", async () => {
		const { context } = createContext({ files: {}, input: { attachmentItemPaths: [], prompt: "what is it" } });

		const result = await runRecognizeImage(context);

		expect(result.ok).toBe(false);
		expect(result.error).toContain("attachmentItemPaths is required");
	});

	it("rejects more images than the limit", async () => {
		const paths = Array.from({ length: agentConfig.maxRecognizeImages + 1 }, () => attachment("a.png"));
		const { context, getLlmClient } = createContext({
			files: { "a.png": PNG },
			input: { attachmentItemPaths: paths, prompt: "what is it" },
		});

		const result = await runRecognizeImage(context);

		expect(result.ok).toBe(false);
		expect(result.error).toContain("too many images");
		expect(getLlmClient).not.toHaveBeenCalled();
	});

	it.each([
		["null", null],
		["blank", "  "],
	])("reports a %s answer of the model as a tool error", async (_name, content) => {
		const { context, imageClient } = createContext({
			files: { "a.png": PNG },
			input: { attachmentItemPaths: [attachment("a.png")], prompt: "what is it" },
		});
		imageClient.chat.streamIteration.mockResolvedValueOnce({ content } as never);

		const result = await runRecognizeImage(context);

		expect(result.ok).toBe(false);
		expect(result.error).toContain("returned no description");
	});

	it.each<[string, AgentLlmEndpoint]>([
		["the server has no image recognition model", { ...ENDPOINT, imageRecognitionModel: undefined }],
		[
			"the endpoint is direct",
			{ kind: "direct", url: "https://api.example.com", apiKey: "k", protocol: "openai-completions" },
		],
	])("is unavailable when %s", async (_name, endpoint) => {
		const { context, getLlmClient } = createContext({
			files: { "a.png": PNG },
			input: { attachmentItemPaths: [attachment("a.png")], prompt: "what is it" },
			endpoint,
		});

		const result = await runRecognizeImage(context);

		expect(result.ok).toBe(false);
		expect(result.error).toContain("no image recognition model is configured");
		expect(getLlmClient).not.toHaveBeenCalled();
	});

	it("asks the image recognition model without the reasoning effort of the chat model", async () => {
		const { context, getLlmClient } = createContext({
			files: { "a.png": PNG },
			input: { attachmentItemPaths: [attachment("a.png")], prompt: "what is it" },
		});

		await runRecognizeImage(context);

		expect(getLlmClient).toHaveBeenCalledWith(
			expect.objectContaining({
				kind: "enterprise",
				url: ENDPOINT.url,
				audioUrl: "https://example.test/ai-agent/audio",
				token: "t",
				...IMAGE_RECOGNITION_MODEL,
				reasoningEffort: undefined,
			}),
		);
	});

	it("passes the abort signal of the turn to the image request", async () => {
		const { signal } = new AbortController();
		const { context, imageClient } = createContext({
			files: { "a.png": PNG },
			input: { attachmentItemPaths: [attachment("a.png")], prompt: "what is it" },
			signal,
		});

		await runRecognizeImage(context);

		expect(imageClient.chat.streamIteration).toHaveBeenCalledWith(
			imageClient.adapter,
			{ body: { built: true } },
			expect.any(Function),
			signal,
		);
	});

	it("reports a failed image request as a tool error", async () => {
		const { context, imageClient } = createContext({
			files: { "a.png": PNG },
			input: { attachmentItemPaths: [attachment("a.png")], prompt: "what is it" },
		});
		imageClient.chat.streamIteration.mockRejectedValueOnce(new Error("Network error"));

		const result = await runRecognizeImage(context);

		expect(result).toMatchObject({ ok: false, error: "Failed to recognize image: Network error" });
	});

	describe("pdf", () => {
		const PAGE_3 = [...PNG, 3];
		const PAGE_1 = [...PNG, 1];

		beforeEach(() => {
			jest.spyOn(FileConverter, "canRenderPdfPages").mockReturnValue(true);
		});

		it("recognizes the requested pages once each and saves them as png attachments", async () => {
			const render = jest
				.spyOn(FileConverter, "renderPdfPages")
				.mockResolvedValue([Uint8Array.from(PAGE_3), Uint8Array.from(PAGE_1)]);
			const { context, imageClient, put } = createContext({
				files: { "Отчёт.pdf": PDF },
				input: { attachmentItemPaths: [attachment("Отчёт.pdf")], prompt: "what is it", pages: [3, 1, 3] },
			});

			const result = await runRecognizeImage(context);

			expect(render).toHaveBeenCalledWith(Uint8Array.from(PDF), [3, 1]);
			const { imageList, pdfPageLabel } = MCP_PROMPT_MAP.recognizeImage;
			expect(imageClient.mapper.buildImageRequestBody).toHaveBeenCalledWith(
				imageClient.adapter,
				`${imageList([pdfPageLabel("Отчёт.pdf", 3), pdfPageLabel("Отчёт.pdf", 1)])}\n\nwhat is it`,
				[
					{ mime: "image/png", base64: Buffer.from(PAGE_3).toString("base64") },
					{ mime: "image/png", base64: Buffer.from(PAGE_1).toString("base64") },
				],
			);
			expect(result).toMatchObject({
				ok: true,
				data: {
					attachmentItemPath: SAVED_ATTACHMENT,
					text: "a cat",
					renderedPages: [
						{ page: 3, attachmentItemPath: savedAttachment(1) },
						{ page: 1, attachmentItemPath: savedAttachment(2) },
					],
				},
			});
			expect(put.mock.calls.slice(1).map(([, [item]]) => [item.name, item.mime])).toEqual([
				["Отчёт-page-3.png", "image/png"],
				["Отчёт-page-1.png", "image/png"],
			]);
		});

		it("labels a pdf page among other images in the order they were passed", async () => {
			jest.spyOn(FileConverter, "renderPdfPages").mockResolvedValue([Uint8Array.from(PAGE_3)]);
			const { context, imageClient } = createContext({
				files: { "a.png": PNG, "Отчёт.pdf": PDF, "shot.png": JPEG },
				input: {
					attachmentItemPaths: [attachment("a.png"), attachment("Отчёт.pdf"), attachment("shot.png")],
					prompt: "what is it",
					pages: [3],
				},
			});

			await runRecognizeImage(context);

			const { imageList, pdfPageLabel } = MCP_PROMPT_MAP.recognizeImage;
			expect(imageClient.mapper.buildImageRequestBody).toHaveBeenCalledWith(
				imageClient.adapter,
				`${imageList(["a.png", pdfPageLabel("Отчёт.pdf", 3), "shot.png"])}\n\nwhat is it`,
				[
					{ mime: "image/png", base64: Buffer.from(PNG).toString("base64") },
					{ mime: "image/png", base64: Buffer.from(PAGE_3).toString("base64") },
					{ mime: "image/jpeg", base64: Buffer.from(JPEG).toString("base64") },
				],
			);
		});

		it("recognizes a pdf by its content, not by its extension", async () => {
			const render = jest.spyOn(FileConverter, "renderPdfPages").mockResolvedValue([Uint8Array.from(PAGE_1)]);
			const { context, put } = createContext({
				files: { "download.bin": PDF },
				input: { attachmentItemPaths: [attachment("download.bin")], prompt: "what is it", pages: [1] },
			});

			const result = await runRecognizeImage(context);

			expect(render).toHaveBeenCalledWith(Uint8Array.from(PDF), [1]);
			expect(result.ok).toBe(true);
			expect(put.mock.calls[1][1][0].name).toBe("download-page-1.png");
		});

		it("rejects a pdf where pages cannot be rendered before calling the model", async () => {
			jest.spyOn(FileConverter, "canRenderPdfPages").mockReturnValue(false);
			const count = jest.spyOn(FileConverter, "countPdfPages");
			const { context, getLlmClient } = createContext({
				files: { "Отчёт.pdf": PDF },
				input: { attachmentItemPaths: [attachment("Отчёт.pdf")], prompt: "what is it" },
			});

			expect((await runRecognizeImage(context)).error).toContain(
				"pdf pages cannot be rendered in this environment: read Отчёт.pdf as text with read_document",
			);
			expect(count).not.toHaveBeenCalled();
			expect(getLlmClient).not.toHaveBeenCalled();
		});

		it("recognizes every page of a short pdf without pages", async () => {
			jest.spyOn(FileConverter, "countPdfPages").mockResolvedValue(2);
			const render = jest
				.spyOn(FileConverter, "renderPdfPages")
				.mockResolvedValue([Uint8Array.from(PAGE_1), Uint8Array.from(PAGE_3)]);
			const { context } = createContext({
				files: { "Отчёт.pdf": PDF },
				input: { attachmentItemPaths: [attachment("Отчёт.pdf")], prompt: "what is it" },
			});

			const result = await runRecognizeImage(context);

			expect(render).toHaveBeenCalledWith(Uint8Array.from(PDF), [1, 2]);
			expect(result.data).toMatchObject({
				renderedPages: [
					{ page: 1, attachmentItemPath: savedAttachment(1) },
					{ page: 2, attachmentItemPath: savedAttachment(2) },
				],
			});
		});

		it("rejects a pdf longer than the image limit without pages", async () => {
			const pageCount = agentConfig.maxRecognizeImages + 1;
			jest.spyOn(FileConverter, "countPdfPages").mockResolvedValue(pageCount);
			const render = jest.spyOn(FileConverter, "renderPdfPages");
			const { context } = createContext({
				files: { "Отчёт.pdf": PDF },
				input: { attachmentItemPaths: [attachment("Отчёт.pdf")], prompt: "what is it" },
			});

			expect((await runRecognizeImage(context)).error).toContain(
				`Отчёт.pdf has ${pageCount} pages: pass pages, max ${agentConfig.maxRecognizeImages} per call`,
			);
			expect(render).not.toHaveBeenCalled();
		});

		it("rejects an empty list of pages", async () => {
			const render = jest.spyOn(FileConverter, "renderPdfPages");
			const { context } = createContext({
				files: { "Отчёт.pdf": PDF },
				input: { attachmentItemPaths: [attachment("Отчёт.pdf")], prompt: "what is it", pages: [] },
			});

			expect((await runRecognizeImage(context)).error).toContain("pages must not be empty");
			expect(render).not.toHaveBeenCalled();
		});

		it("rejects pages without a pdf", async () => {
			const { context, getLlmClient } = createContext({
				files: { "a.png": PNG },
				input: { attachmentItemPaths: [attachment("a.png")], prompt: "what is it", pages: [1] },
			});

			expect((await runRecognizeImage(context)).error).toContain("pages is only for a pdf");
			expect(getLlmClient).not.toHaveBeenCalled();
		});

		it("rejects more than one pdf", async () => {
			const render = jest.spyOn(FileConverter, "renderPdfPages");
			const { context } = createContext({
				files: { "Отчёт.pdf": PDF, "b.pdf": PDF },
				input: {
					attachmentItemPaths: [attachment("Отчёт.pdf"), attachment("b.pdf")],
					prompt: "what is it",
					pages: [1],
				},
			});

			expect((await runRecognizeImage(context)).error).toContain("only one pdf per call, got 2");
			expect(render).not.toHaveBeenCalled();
		});

		it("counts every pdf page towards the image limit", async () => {
			const render = jest.spyOn(FileConverter, "renderPdfPages");
			const pages = Array.from({ length: agentConfig.maxRecognizeImages }, (_, index) => index + 1);
			const { context } = createContext({
				files: { "a.png": PNG, "Отчёт.pdf": PDF },
				input: {
					attachmentItemPaths: [attachment("a.png"), attachment("Отчёт.pdf")],
					prompt: "what is it",
					pages,
				},
			});

			expect((await runRecognizeImage(context)).error).toContain(
				`too many images: ${agentConfig.maxRecognizeImages + 1}, max ${agentConfig.maxRecognizeImages}`,
			);
			expect(render).not.toHaveBeenCalled();
		});
	});

	describe("read-only mode (docportal)", () => {
		beforeEach(() => {
			mockMode = "readOnly";
		});

		it("recognizes an article resource and returns text directly without saving an attachment", async () => {
			jest.spyOn(LinkAdapter, "readResource").mockResolvedValue(Buffer.from(PNG));
			const { context, put } = createContext({
				files: {},
				input: { attachmentItemPaths: ["@resources/r1"], prompt: "what is it" },
			});
			context.app.agentManager.sessions.fileHandles("sess-1")?.issue({
				kind: "resource",
				catalogName: "docs",
				articleItemPath: "guides/setup",
				resourceName: "diagram.png",
			});

			const result = await runRecognizeImage(context);

			expect(result).toMatchObject({ ok: true, data: { text: "a cat" } });
			expect(result.data).toEqual({ text: "a cat" });
			expect(put).not.toHaveBeenCalled();
		});

		it("rejects chat attachments in read-only mode", async () => {
			const { context, getLlmClient } = createContext({
				files: { "a.png": PNG },
				input: { attachmentItemPaths: [attachment("a.png")], prompt: "what is it" },
			});

			const result = await runRecognizeImage(context);

			expect(result.ok).toBe(false);
			expect(result.error).toContain("attachmentItemPath must be @resources/r<n>");
			expect(getLlmClient).not.toHaveBeenCalled();
		});

		it("rejects pdf files in read-only mode even when pdf rendering is available", async () => {
			jest.spyOn(FileConverter, "canRenderPdfPages").mockReturnValue(true);
			jest.spyOn(LinkAdapter, "readResource").mockResolvedValue(Buffer.from(PDF));
			const { context, getLlmClient } = createContext({
				files: {},
				input: { attachmentItemPaths: ["@resources/r1"], prompt: "what is it" },
			});
			context.app.agentManager.sessions.fileHandles("sess-1")?.issue({
				kind: "resource",
				catalogName: "docs",
				articleItemPath: "guides/setup",
				resourceName: "report.pdf",
			});

			const result = await runRecognizeImage(context);

			expect(result.ok).toBe(false);
			expect(result.error).toContain(
				"pdf pages cannot be rendered in this environment: read report.pdf as text with read_document",
			);
			expect(getLlmClient).not.toHaveBeenCalled();
		});

		it("skips external draw.io image urls in read-only mode while recognizing embedded data URIs", async () => {
			jest.spyOn(LinkAdapter, "readResource").mockResolvedValue(Buffer.from("<mxfile/>"));
			jest.spyOn(DrawioReader, "readFile").mockResolvedValue({
				format: "drawio",
				mode: "structure+image",
				scale: { status: "unconfirmed", unit: "canvas-unit", physicalCalibrationConfirmed: false },
				pages: [],
				images: [
					{ source: "style", url: "https://example.com/external.png" },
					{ source: "style", dataUri: `data:image/png;base64,${Buffer.from(PNG).toString("base64")}` },
				],
				renderedText: [],
				notes: [],
			});
			const { context, imageClient } = createContext({
				files: {},
				input: { attachmentItemPaths: ["@resources/r1"], prompt: "describe" },
			});
			context.app.agentManager.sessions.fileHandles("sess-1")?.issue({
				kind: "resource",
				catalogName: "docs",
				articleItemPath: "guides/setup",
				resourceName: "arch.drawio",
			});

			const result = await runRecognizeImage(context);

			expect(result).toMatchObject({ ok: true, data: { text: "a cat" } });
			expect(imageClient.mapper.buildImageRequestBody).toHaveBeenCalledWith(imageClient.adapter, "describe", [
				{ mime: "image/png", base64: Buffer.from(PNG).toString("base64") },
			]);
		});

		it("truncates descriptions exceeding readMaxChars in read-only mode", async () => {
			jest.spyOn(LinkAdapter, "readResource").mockResolvedValue(Buffer.from(PNG));
			const { context, imageClient, put } = createContext({
				files: {},
				input: { attachmentItemPaths: ["@resources/r1"], prompt: "describe" },
			});
			const longText = "a".repeat(agentConfig.readMaxChars + 50);
			imageClient.chat.streamIteration.mockResolvedValueOnce({ content: longText });
			context.app.agentManager.sessions.fileHandles("sess-1")?.issue({
				kind: "resource",
				catalogName: "docs",
				articleItemPath: "guides/setup",
				resourceName: "diagram.png",
			});

			const result = await runRecognizeImage(context);

			expect(result).toMatchObject({
				ok: true,
				data: { text: `${"a".repeat(agentConfig.readMaxChars)}\n...` },
			});
			expect(put).not.toHaveBeenCalled();
		});
	});
});
