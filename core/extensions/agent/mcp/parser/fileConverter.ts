import resolveBackendModule from "@app/resolveModule/backend";
import Path from "@core/FileProvider/Path/Path";
import { ImageDimensionsFinder } from "@ext/markdown/elements/image/word/ImageDimensionsFinder";
import assert from "assert";
import type { PDFPageProxy } from "pdfjs-dist";
import { agentConfig } from "../../core/agentConfig";
import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";
import { DrawioReader } from "./drawioReader";

const SVG_ROOT_RE = /^\s*(<\?xml[^>]*\?>\s*)?(<!--(?:(?!-->)[\s\S])*-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s/>]/i;

export class FileConverter {
	private constructor() {}

	static isConvertible(fileName: string): boolean {
		return this._hasExtension(fileName, agentConfig.convertibleAttachmentExtensions);
	}

	static isBinaryAttachment(fileName: string): boolean {
		return this._hasExtension(fileName, agentConfig.binaryAttachmentExtensions);
	}

	static isImage(fileName: string): boolean {
		return this._hasExtension(fileName, agentConfig.imageAttachmentExtensions);
	}

	static async readDiagram(fileName: string, bytes: Uint8Array): Promise<string | null> {
		const lower = fileName.toLowerCase();
		const candidate =
			lower.endsWith(".drawio") ||
			lower.endsWith(".drawio.svg") ||
			lower.endsWith(".svg") ||
			lower.endsWith(".png") ||
			[0x89, 0x50, 0x4e, 0x47].every((byte, index) => bytes[index] === byte);
		if (!candidate) return null;
		return DrawioReader.readFileText(fileName, bytes);
	}

	static async toAgentText(fileName: string, bytes: Uint8Array): Promise<string> {
		const diagram = await this.readDiagram(fileName, bytes);
		if (diagram !== null) return diagram;
		assert(
			!this._hasExtension(fileName, agentConfig.diagramAttachmentExtensions),
			"File is not a readable draw.io diagram",
		);
		if (this._hasExtension(fileName, agentConfig.spreadsheetAttachmentExtensions))
			return this._parseSpreadsheet(bytes);
		const extension = this._getFileExtension(fileName);
		switch (extension) {
			case "docx":
				return this._parseDocx(bytes);
			case "pdf":
				return this._parsePdf(bytes);
			default:
				assert(
					!this.isBinaryAttachment(fileName) && !this.isImage(fileName),
					`Cannot read this file type: ${extension || "(none)"}`,
				);
				return new TextDecoder("utf-8").decode(bytes);
		}
	}

	private static _getFileExtension(fileName: string): string {
		return new Path(fileName).extension?.toLowerCase() ?? "";
	}

	private static _hasExtension(fileName: string, extensions: string[]): boolean {
		const extension = this._getFileExtension(fileName);
		return !!extension && extensions.includes(extension);
	}

	private static async _parseDocx(bytes: Uint8Array): Promise<string> {
		const mammoth = await import("mammoth");
		const arrayBuffer = Uint8Array.from(bytes).buffer as ArrayBuffer;
		const result = await mammoth.extractRawText({ arrayBuffer });
		return result.value.trim();
	}

	private static async _parseSpreadsheet(bytes: Uint8Array): Promise<string> {
		const xlsxLib = await import("@e965/xlsx");
		const workbook = xlsxLib.read(bytes, { type: "array" });
		const sections: string[] = [];
		for (const sheetName of workbook.SheetNames) {
			const worksheet = workbook.Sheets[sheetName];
			if (!worksheet) continue;
			const csv = xlsxLib.utils.sheet_to_csv(worksheet, { blankrows: false }).trim();
			if (!csv) continue;
			sections.push(`# ${sheetName}\n${csv}`);
		}
		return sections.join("\n\n").trim();
	}

	static async countPdfPages(bytes: Uint8Array): Promise<number> {
		const document = await this._openPdf(bytes);
		try {
			return document.numPages;
		} finally {
			await document.destroy();
		}
	}

	static isSvg(bytes: Uint8Array): boolean {
		return SVG_ROOT_RE.test(new TextDecoder("utf-8").decode(bytes));
	}

	static async renderSvg(bytes: Uint8Array): Promise<Uint8Array> {
		const svg = new TextDecoder("utf-8").decode(bytes);
		const size = ImageDimensionsFinder.getSvgDimensions(svg);
		assert(size.width > 0 && size.height > 0, "svg has no width, height or viewBox");
		const scale = agentConfig.pdfPageImageMaxSidePx / Math.max(size.width, size.height);
		return new Uint8Array(await resolveBackendModule("svgToPng")(svg, size, scale));
	}

	static canRenderPdfPages(): boolean {
		return typeof OffscreenCanvas !== "undefined";
	}

	static async renderPdfPages(bytes: Uint8Array, pageNumbers: number[]): Promise<Uint8Array[]> {
		const document = await this._openPdf(bytes);
		try {
			for (const pageNumber of pageNumbers) {
				assert(Number.isInteger(pageNumber), `page must be an integer, got: ${JSON.stringify(pageNumber)}`);
				assert(
					pageNumber >= 1 && pageNumber <= document.numPages,
					`page ${pageNumber} is out of range: the document has ${document.numPages} pages`,
				);
			}
			const images: Uint8Array[] = [];
			for (const pageNumber of pageNumbers) {
				images.push(await this._renderPdfPage(await document.getPage(pageNumber)));
			}
			return images;
		} finally {
			await document.destroy();
		}
	}

	private static async _openPdf(bytes: Uint8Array) {
		const pdfjs = await resolveBackendModule("getPdfjs")();
		return pdfjs.getDocument({ data: Uint8Array.from(bytes), verbosity: 0 }).promise;
	}

	private static async _renderPdfPage(page: PDFPageProxy): Promise<Uint8Array> {
		const { width, height } = page.getViewport({ scale: 1 });
		const viewport = page.getViewport({ scale: agentConfig.pdfPageImageMaxSidePx / Math.max(width, height) });
		const canvas = new OffscreenCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
		const canvasContext = canvas.getContext("2d");
		assert(canvasContext, "2d canvas context is unavailable");
		await page.render({ canvasContext: canvasContext as unknown as CanvasRenderingContext2D, viewport }).promise;
		const blob = await canvas.convertToBlob({ type: "image/png" });
		return new Uint8Array(await blob.arrayBuffer());
	}

	private static async _parsePdf(bytes: Uint8Array): Promise<string> {
		const document = await this._openPdf(bytes);
		try {
			const pages: string[] = [];
			for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
				const page = await document.getPage(pageNumber);
				const textContent = await page.getTextContent();
				const parts: string[] = [];
				for (const item of textContent.items) {
					if (!("str" in item)) continue;
					parts.push(item.str);
					if (item.hasEOL) parts.push("\n");
				}
				const text = parts.join("").trim();
				pages.push(
					`${MCP_PROMPT_MAP.pdfPage.heading(pageNumber, document.numPages)}\n\n${text || MCP_PROMPT_MAP.pdfPage.noText}`,
				);
			}
			return pages.join("\n\n");
		} finally {
			await document.destroy();
		}
	}
}
