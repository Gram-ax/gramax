/** @jest-environment node */
import { initBackendModules } from "@app/resolveModule/backend";
import sharp from "sharp";
import { agentConfig } from "../../core/agentConfig";
import { FileConverter } from "./fileConverter";

const bytes = (text: string) => new TextEncoder().encode(text);

const DIAGRAM_WITH_TEXT_AS_CURVES = bytes(
	'<svg xmlns="http://www.w3.org/2000/svg" width="1236" height="1399" viewBox="0 0 1236 1399" content="&lt;mxfile/&gt;">' +
		'<rect width="1236" height="1399" fill="#fff" /><path d="M10 10 L200 10 L200 60 Z" fill="#000" /></svg>',
);

beforeAll(async () => {
	await initBackendModules();
});

describe("FileConverter svg", () => {
	test("renders a draw.io svg to a png whose longer side fits the image limit", async () => {
		const png = await FileConverter.renderSvg(DIAGRAM_WITH_TEXT_AS_CURVES);

		const { format, width, height } = await sharp(Buffer.from(png)).metadata();
		expect(format).toBe("png");
		expect(Math.abs(height - agentConfig.pdfPageImageMaxSidePx)).toBeLessThanOrEqual(1);
		expect(Math.abs(width - (1236 / 1399) * agentConfig.pdfPageImageMaxSidePx)).toBeLessThanOrEqual(1);
	});

	test("tells an svg from other text", () => {
		expect(FileConverter.isSvg(DIAGRAM_WITH_TEXT_AS_CURVES)).toBe(true);
		expect(FileConverter.isSvg(bytes('<?xml version="1.0"?>\n<!-- drawio -->\n<svg width="1"/>'))).toBe(true);
		expect(FileConverter.isSvg(bytes("<html><svg /></html>"))).toBe(false);
		expect(FileConverter.isSvg(bytes("plain text"))).toBe(false);
	});

	test("does not backtrack exponentially through adjacent comments", () => {
		expect(FileConverter.isSvg(bytes(`${"<!--a-->".repeat(40)}<html>`))).toBe(false);
	});
});
