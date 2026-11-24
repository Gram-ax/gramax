import DiagramType from "@core/components/Diagram/DiagramType";
import { pdfDiagramRenderer } from "@ext/markdown/elements/diagrams/pdf/pdfDiagramRenderer";
import { BASE_CONFIG, FONT_SIZE_COEFFICIENT, IMAGE_SCALE_FACTOR, MAX_WIDTH } from "@ext/pdfExport/config";
import type { NodeOptions, pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import type { JSONContent } from "@tiptap/core";
import type { ContentStack } from "pdfmake/interfaces";

export async function plantUmlHandler(
	node: JSONContent,
	context: pdfRenderContext,
	options?: NodeOptions,
): Promise<ContentStack> {
	let originalWidth = parseInt(node.attrs.width) || MAX_WIDTH;

	if (options?.colWidth) {
		originalWidth = Math.min(originalWidth, options.colWidth);
	}

	const { base64, size } = await pdfDiagramRenderer.renderSimpleDiagram(
		node,
		DiagramType["plant-uml"],
		context.resourceManager,
		originalWidth,
		context.parserContext.getDiagramRendererServerUrl(),
	);

	return {
		stack: [
			{
				image: base64,
				width: size.width * IMAGE_SCALE_FACTOR,
				margin: [0, 0, 0, BASE_CONFIG.FONT_SIZE * 0.5],
			},
			{
				text: node.attrs.title || "",
				margin: [0, -BASE_CONFIG.FONT_SIZE * 0.25, 0, BASE_CONFIG.FONT_SIZE * 0.5],
				fontSize: BASE_CONFIG.FONT_SIZE * FONT_SIZE_COEFFICIENT,
				italics: true,
			},
		],
		alignment: "center",
	};
}
