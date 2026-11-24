import docx from "@dynamicImports/docx";
import type UiLanguage from "@ext/localization/core/model/Language";
import { reportDiagramError } from "@ext/markdown/elements/diagrams/logic/diagramErrors";
import getDiagramContent from "@ext/markdown/elements/diagrams/logic/getDiagramContent";
import { BaseImageProcessor } from "@ext/markdown/elements/image/export/BaseImageProcessor";
import { ImageDimensionsFinder } from "@ext/markdown/elements/image/word/ImageDimensionsFinder";
import { errorWordLayout } from "@ext/wordExport/error";
import type { AddOptionsWord, ImageDimensions } from "@ext/wordExport/options/WordTypes";
import { diagramString, WordFontStyles } from "@ext/wordExport/options/wordExportSettings";
import type { JSONContent } from "@tiptap/core";
import Diagrams from "../../../../../logic/components/Diagram/Diagrams";
import type DiagramType from "../../../../../logic/components/Diagram/DiagramType";
import type ResourceManager from "../../../../../logic/Resource/ResourceManager";
import type { Tag } from "../../../core/render/logic/Markdoc";

export class WordDiagramRenderer {
	static async renderSimpleDiagram(
		tag: Tag | JSONContent,
		addOptions: AddOptionsWord,
		diagramType: DiagramType,
		resourceManager: ResourceManager,
		language: UiLanguage,
		diagramRendererServerUrl?: string,
	) {
		const attrs = "attributes" in tag ? tag.attributes : tag.attrs;
		if (attrs.src && attrs.content) return;

		try {
			const { Paragraph, TextRun } = await docx();
			const diagramContent = await WordDiagramRenderer.getDiagramContent(tag, resourceManager);
			const diagram = await new Diagrams(diagramRendererServerUrl).getDiagram(diagramType, diagramContent);
			const paragraphs = [await WordDiagramRenderer.renderSvg(diagram, addOptions)];

			if (attrs.title)
				paragraphs.push(
					new Paragraph({
						children: [new TextRun({ text: attrs.title })],
						style: WordFontStyles.pictureTitle,
					}),
				);

			return paragraphs;
		} catch (error) {
			reportDiagramError(error, { type: diagramType, phase: "word-export" });
			return errorWordLayout(diagramString(language), language);
		}
	}

	static async renderSvg(svg: string, addOptions: AddOptionsWord) {
		const size = ImageDimensionsFinder.getSvgDimensions(svg, addOptions?.maxPictureWidth);
		return WordDiagramRenderer._getParagraphWithImage(await BaseImageProcessor.svgToPng(svg, size), size);
	}

	static async getDiagramContent(tag: Tag | JSONContent, resourceManager: ResourceManager) {
		const attrs = "attributes" in tag ? tag.attributes : tag.attrs;
		return getDiagramContent(attrs, resourceManager);
	}

	private static async _getParagraphWithImage(
		diagramImage: string | Buffer | Uint8Array | ArrayBuffer,
		size: ImageDimensions,
	) {
		const { Paragraph } = await docx();
		return new Paragraph({
			children: [await WordDiagramRenderer._getImageRun(diagramImage, size)],
			style: WordFontStyles.picture,
		});
	}

	private static async _getImageRun(diagramImage: string | Buffer | Uint8Array | ArrayBuffer, size: ImageDimensions) {
		const { ImageRun } = await docx();
		return new ImageRun({
			data: diagramImage,
			transformation: {
				height: size.height,
				width: size.width,
			},
		});
	}
}
