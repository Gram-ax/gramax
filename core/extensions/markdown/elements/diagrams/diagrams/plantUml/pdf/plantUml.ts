import DiagramType from "@core/components/Diagram/DiagramType";
import { codeBlockHandler } from "@ext/markdown/elements/codeBlockLowlight/pdf/code";
import { isSaltMockup } from "@ext/markdown/elements/diagrams/diagrams/salt/isSaltSource";
import { reportDiagramError } from "@ext/markdown/elements/diagrams/logic/diagramErrors";
import { pdfDiagramRenderer } from "@ext/markdown/elements/diagrams/pdf/pdfDiagramRenderer";
import { BASE_CONFIG, FONT_SIZE_COEFFICIENT, IMAGE_SCALE_FACTOR, MAX_WIDTH } from "@ext/pdfExport/config";
import type { NodeOptions, pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import type { JSONContent } from "@tiptap/core";
import type { ContentStack, ContentTable } from "pdfmake/interfaces";

export async function plantUmlHandler(
	node: JSONContent,
	context: pdfRenderContext,
	options?: NodeOptions,
): Promise<ContentStack | ContentTable> {
	// A file that cannot be read is not Salt: the diagram below reports it as any diagram does. A mockup goes as its
	// source; a flow of screens the diagram service still draws, so it stays the picture it was.
	const source = await pdfDiagramRenderer.getDiagramContent(node, context.resourceManager).catch((error) => {
		reportDiagramError(error, { type: DiagramType["plant-uml"], phase: "pdf-export" });
		return null;
	});
	if (isSaltMockup(source)) {
		try {
			return await codeBlockHandler({ type: "code_block", content: [{ type: "text", text: source }] });
		} catch (error) {
			reportDiagramError(error, { type: DiagramType.salt, phase: "pdf-export" });
			throw error;
		}
	}

	let originalWidth = parseInt(node.attrs.width, 10) || MAX_WIDTH;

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
