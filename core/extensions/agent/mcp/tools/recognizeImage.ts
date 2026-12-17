import assert from "assert";
import { agentConfig } from "../../core/agentConfig";
import { getAgentMode } from "../../core/agentMode";
import type { AgentLlmImage } from "../../llm/agentLlmContracts";
import type { AgentLlmEndpoint } from "../../llm/agentLlmEndpoint";
import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";
import { FileConverter } from "../parser";
import { type DrawioImage, DrawioReader } from "../parser/drawioReader";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { Attachment } from "../utils/attachment";

type RecognizeImageInput = {
	attachmentItemPaths: string[];
	prompt: string;
	pages?: number[];
	mode?: "embedded-images" | "visual-fallback";
};

type ImageSource = { kind: "image"; filename: string; image: AgentLlmImage };
type PdfSource = { kind: "pdf"; filename: string; baseName: string; bytes: Uint8Array };

const IMAGE_SIGNATURES: { mime: string; parts: { offset: number; bytes: number[] }[] }[] = [
	{ mime: "image/png", parts: [{ offset: 0, bytes: [0x89, 0x50, 0x4e, 0x47] }] },
	{ mime: "image/jpeg", parts: [{ offset: 0, bytes: [0xff, 0xd8, 0xff] }] },
	{ mime: "image/gif", parts: [{ offset: 0, bytes: [0x47, 0x49, 0x46, 0x38] }] },
	{
		mime: "image/webp",
		parts: [
			{ offset: 0, bytes: [0x52, 0x49, 0x46, 0x46] },
			{ offset: 8, bytes: [0x57, 0x45, 0x42, 0x50] },
		],
	},
];

const detectImageMime = (content: Uint8Array): string | undefined =>
	IMAGE_SIGNATURES.find(({ parts }) =>
		parts.every(({ offset, bytes }) => bytes.every((byte, index) => content[offset + index] === byte)),
	)?.mime;

const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d];

const isPdf = (content: Uint8Array) => PDF_SIGNATURE.every((byte, index) => content[index] === byte);

export const getImageRecognitionEndpoint = (endpoint: AgentLlmEndpoint): AgentLlmEndpoint | undefined => {
	if (endpoint.kind === "direct" || !endpoint.imageRecognitionModel) return undefined;
	return { ...endpoint, ...endpoint.imageRecognitionModel, reasoningEffort: undefined };
};

const toBase64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

const dataUriBytes = (dataUri: string): Uint8Array => {
	const comma = dataUri.indexOf(",");
	assert(comma >= 0, "invalid image data URI");
	const metadata = dataUri.slice(0, comma);
	const payload = dataUri.slice(comma + 1);
	if (metadata.includes(";base64")) return Uint8Array.from(Buffer.from(payload, "base64"));
	const base64 = Uint8Array.from(Buffer.from(payload, "base64"));
	if (detectImageMime(base64) || FileConverter.isSvg(base64)) return base64;
	return new TextEncoder().encode(decodeURIComponent(payload));
};

const toImageSource = async (filename: string, bytes: Uint8Array): Promise<ImageSource> => {
	assert(
		bytes.byteLength <= agentConfig.maxImageAttachmentBytes,
		`image exceeds ${agentConfig.maxImageAttachmentMb} MB: ${filename}`,
	);
	const mime = detectImageMime(bytes);
	if (!mime && FileConverter.isSvg(bytes)) {
		const png = await FileConverter.renderSvg(bytes);
		return { kind: "image", filename, image: { mime: "image/png", base64: toBase64(png) } };
	}
	assert(mime, `unsupported image type: ${filename}`);
	return { kind: "image", filename, image: { mime, base64: toBase64(bytes) } };
};

const loadDrawioImage = async (
	image: DrawioImage,
	index: number,
	context: ToolExecutionContext,
): Promise<ImageSource | null> => {
	if (image.dataUri) return toImageSource(`drawio-image-${index + 1}`, dataUriBytes(image.dataUri));
	if (getAgentMode() === "readOnly") return null;
	if (image.url?.startsWith("http://") || image.url?.startsWith("https://")) {
		const loaded = await Attachment.load(Attachment.parsePath(image.url), context);
		return toImageSource(loaded.filename || `drawio-image-${index + 1}`, loaded.bytes);
	}
	return null;
};

const loadSources = async (
	attachmentItemPath: string,
	context: ToolExecutionContext,
	mode: RecognizeImageInput["mode"],
): Promise<(ImageSource | PdfSource)[]> => {
	const parsed = Attachment.parsePath(attachmentItemPath);
	const { filename, bytes } = await Attachment.load(parsed, context);
	if (isPdf(bytes)) {
		assert(
			getAgentMode() !== "readOnly" && FileConverter.canRenderPdfPages(),
			`pdf pages cannot be rendered in this environment: read ${filename} as text with read_document`,
		);
		return [{ kind: "pdf", filename, baseName: Attachment.baseName(parsed, context), bytes }];
	}
	const drawio = await DrawioReader.readFile(filename, bytes);
	if (drawio) {
		if (mode === "visual-fallback") return [await toImageSource(filename, bytes)];
		if (drawio.images.length) {
			const images = await Promise.all(
				drawio.images.map((image, index) => loadDrawioImage(image, index, context)),
			);
			const available = images.filter((image): image is ImageSource => image !== null);
			assert(available.length, "draw.io diagram references images, but none can be loaded");
			return available;
		}
		assert(
			false,
			"draw.io diagram has no embedded images; use read_document for structure, or visual-fallback only for SVG text converted to curves",
		);
	}
	return [await toImageSource(filename, bytes)];
};

const choosePdfPages = async (pdf: PdfSource | undefined, pages: number[] | undefined): Promise<number[]> => {
	if (!pdf) {
		assert(pages === undefined, "pages is only for a pdf");
		return [];
	}
	if (pages !== undefined) {
		assert(Array.isArray(pages) && pages.length > 0, "pages must not be empty");
		return [...new Set(pages)];
	}
	const pageCount = await FileConverter.countPdfPages(pdf.bytes);
	assert(
		pageCount <= agentConfig.maxRecognizeImages,
		`${pdf.filename} has ${pageCount} pages: pass pages, max ${agentConfig.maxRecognizeImages} per call`,
	);
	return Array.from({ length: pageCount }, (_, index) => index + 1);
};

export async function runRecognizeImage(context: ToolExecutionContext): Promise<ToolExecutionResult> {
	const { app, input, llmClient, signal } = context;
	const { attachmentItemPaths, prompt, pages, mode } = input as RecognizeImageInput;
	if (!llmClient) return fail("recognize_image: missing execution context");

	const imageEndpoint = getImageRecognitionEndpoint(llmClient.adapter.endpoint);
	if (!imageEndpoint) {
		return fail("Image recognition is unavailable: no image recognition model is configured");
	}

	try {
		assert(Array.isArray(attachmentItemPaths) && attachmentItemPaths.length > 0, "attachmentItemPaths is required");
		assert(typeof prompt === "string" && prompt.trim(), "prompt is required");
		const sources = (await Promise.all(attachmentItemPaths.map((path) => loadSources(path, context, mode)))).flat();
		const pdfs = sources.filter((source): source is PdfSource => source.kind === "pdf");
		assert(pdfs.length <= 1, `only one pdf per call, got ${pdfs.length}`);
		const [pdf] = pdfs;
		const pdfPages = await choosePdfPages(pdf, pages);
		const imageCount = sources.length - pdfs.length + pdfPages.length;
		assert(
			imageCount <= agentConfig.maxRecognizeImages,
			`too many images: ${imageCount}, max ${agentConfig.maxRecognizeImages}`,
		);

		const pageImages = pdf ? await FileConverter.renderPdfPages(pdf.bytes, pdfPages) : [];
		const labeledImages = sources.flatMap((source) =>
			source.kind === "image"
				? [{ label: source.filename, image: source.image }]
				: pageImages.map((bytes, index) => ({
						label: MCP_PROMPT_MAP.recognizeImage.pdfPageLabel(source.filename, pdfPages[index]),
						image: { mime: "image/png", base64: toBase64(bytes) },
					})),
		);
		const modelPrompt =
			labeledImages.length > 1
				? `${MCP_PROMPT_MAP.recognizeImage.imageList(labeledImages.map(({ label }) => label))}\n\n${prompt}`
				: prompt;

		const imageClient = app.agentManager.getLlmClient(imageEndpoint);
		const requestBody = imageClient.mapper.buildImageRequestBody(
			imageClient.adapter,
			modelPrompt,
			labeledImages.map(({ image }) => image),
		);
		const { content } = await imageClient.chat.streamIteration(imageClient.adapter, requestBody, () => {}, signal);
		assert(content?.trim(), "image recognition model returned no description");
		if (getAgentMode() === "readOnly") {
			const text =
				content.length > agentConfig.readMaxChars
					? `${content.slice(0, agentConfig.readMaxChars)}\n...`
					: content;
			return ok({ text });
		}
		const filename = `${Attachment.baseName(Attachment.parsePath(attachmentItemPaths[0]), context) || "image"}-description.md`;
		const description = await Attachment.saveText(context, filename, content);
		if (!pdf) return ok(description);

		const pdfName = pdf.baseName || "document";
		const renderedPages: { page: number; attachmentItemPath: string }[] = [];
		for (const [index, bytes] of pageImages.entries()) {
			const page = pdfPages[index];
			const attachmentItemPath = await Attachment.saveBytes(
				context,
				`${pdfName}-page-${page}.png`,
				"image/png",
				bytes,
			);
			renderedPages.push({ page, attachmentItemPath });
		}
		return ok({ ...description, renderedPages });
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(`Failed to recognize image: ${msg}`);
	}
}
