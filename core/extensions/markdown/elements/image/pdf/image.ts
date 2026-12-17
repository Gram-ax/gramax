import Path from "@core/FileProvider/Path/Path";
import { PDFImageExporter } from "@ext/markdown/elements/image/pdf/PdfImageProcessor";
import { BASE_CONFIG, FONT_SIZE_COEFFICIENT, IMAGE_SCALE_FACTOR, MAX_HEIGTH, MAX_WIDTH } from "@ext/pdfExport/config";
import type { NodeOptions, pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import type { JSONContent } from "@tiptap/core";
import type { ContentStack, ContentTable } from "pdfmake/interfaces";

export async function imageHandler(
	node: JSONContent,
	context: pdfRenderContext,
	options?: NodeOptions,
): Promise<ContentStack | ContentTable> {
	const originalWidth = parseInt(node.attrs.width) || MAX_WIDTH;

	const { base64, size } = await PDFImageExporter.getImageByPath(
		new Path(node.attrs.src),
		context.resourceManager,
		originalWidth,
		MAX_HEIGTH,
		node.attrs?.crop,
		node.attrs?.objects,
		node.attrs?.scale,
	);

	const annotationTexts = node?.attrs?.objects
		.map((annotation, index) => {
			if (annotation.text) {
				return `${index + 1}. ${annotation.text}`;
			}
			return null;
		})
		.filter((text) => text !== null)
		.join(" ");

	return {
		stack: [
			{
				image: base64,
				width: Math.min(size.width * IMAGE_SCALE_FACTOR, options?.colWidth || MAX_WIDTH),
				margin: [0, 0, 0, BASE_CONFIG.FONT_SIZE * 0.5],
			},
			{
				text: node.attrs.title || "",
				margin: [0, -BASE_CONFIG.FONT_SIZE * 0.25, 0, BASE_CONFIG.FONT_SIZE * 0.25],
				lineHeight: BASE_CONFIG.LINE_HEIGHT,
				fontSize: BASE_CONFIG.FONT_SIZE * FONT_SIZE_COEFFICIENT,
				italics: true,
			},
			{
				text: annotationTexts || "",
				lineHeight: BASE_CONFIG.LINE_HEIGHT,
				fontSize: BASE_CONFIG.FONT_SIZE * FONT_SIZE_COEFFICIENT,
				italics: true,
			},
		],
		alignment: "center",
	};
}
