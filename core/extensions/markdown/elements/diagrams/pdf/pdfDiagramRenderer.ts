/** biome-ignore-all lint/complexity/noStaticOnlyClass: expected */
import Diagrams from "@core/components/Diagram/Diagrams";
import type DiagramType from "@core/components/Diagram/DiagramType";
import type ResourceManager from "@core/Resource/ResourceManager";
import { reportDiagramError } from "@ext/markdown/elements/diagrams/logic/diagramErrors";
import getDiagramContent from "@ext/markdown/elements/diagrams/logic/getDiagramContent";
import { PDFImageExporter } from "@ext/markdown/elements/image/pdf/PdfImageProcessor";
import type { JSONContent } from "@tiptap/core";

export class pdfDiagramRenderer {
	static async renderSimpleDiagram(
		node: JSONContent,
		diagramType: DiagramType,
		resourceManager: ResourceManager,
		maxWidth?: number,
		diagramRendererServerUrl?: string,
	) {
		if (node.attrs.src && node.attrs.content) return;

		try {
			const diagramContent = await this.getDiagramContent(node, resourceManager);
			const diagram = await new Diagrams(diagramRendererServerUrl).getDiagram(diagramType, diagramContent);
			return await PDFImageExporter.getImageFromSvgString(diagram, maxWidth);
		} catch (error) {
			reportDiagramError(error, { type: diagramType, phase: "pdf-export" });
		}
	}

	static async getDiagramContent(node: JSONContent, resourceManager: ResourceManager) {
		return getDiagramContent(node.attrs, resourceManager);
	}
}
