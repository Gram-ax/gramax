import DiagramType from "@core/components/Diagram/DiagramType";
import isMermaidExportedAsSource from "@ext/markdown/elements/diagrams/diagrams/mermaid/isMermaidExportedAsSource";
import { reportDiagramError } from "@ext/markdown/elements/diagrams/logic/diagramErrors";
import { pdfDiagramRenderer } from "@ext/markdown/elements/diagrams/pdf/pdfDiagramRenderer";
import { BASE_CONFIG, COLOR_CONFIG, FONT_SIZE_COEFFICIENT, IMAGE_SCALE_FACTOR, MAX_WIDTH } from "@ext/pdfExport/config";
import type { NodeOptions, pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import type { JSONContent } from "@tiptap/core";
import type { ContentStack, ContentTable } from "pdfmake/interfaces";

export async function mermaidHandler(
	node: JSONContent,
	context: pdfRenderContext,
	options?: NodeOptions,
): Promise<ContentStack | ContentTable> {
	if (isMermaidExportedAsSource()) {
		try {
			return await createTable(node, context);
		} catch (error) {
			reportDiagramError(error, { type: DiagramType.mermaid, phase: "pdf-export" });
			throw error;
		}
	}

	return renderDiagram(node, context, options);
}

async function createTable(node: JSONContent, context: pdfRenderContext): Promise<ContentTable> {
	const textContent = await pdfDiagramRenderer.getDiagramContent(node, context.resourceManager);

	return {
		table: {
			dontBreakRows: true,
			widths: ["*"],
			body: [
				[
					{
						text: textContent,
						fontSize: BASE_CONFIG.FONT_SIZE * FONT_SIZE_COEFFICIENT,
						fillColor: COLOR_CONFIG.codeBlock.fillColor,
						margin: [
							BASE_CONFIG.FONT_SIZE * 1.25,
							BASE_CONFIG.FONT_SIZE * 1.25,
							BASE_CONFIG.FONT_SIZE * 1.25,
							BASE_CONFIG.FONT_SIZE * 1.25 - BASE_CONFIG.LINE_HEIGHT_MARGIN,
						],
						lineHeight: 1.2,
						font: "Menlo",
						color: COLOR_CONFIG.codeBlock.textColor,
						preserveLeadingSpaces: true,
					},
				],
			],
		},
		layout: "noBorders",
	};
}

async function renderDiagram(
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
		DiagramType["mermaid"],
		context.resourceManager,
		originalWidth,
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
