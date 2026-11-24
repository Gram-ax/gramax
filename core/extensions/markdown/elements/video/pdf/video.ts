import Path from "@core/FileProvider/Path/Path";
import t from "@ext/localization/locale/translate";
import type { Tag } from "@ext/markdown/core/render/logic/Markdoc";
import { PDFImageExporter } from "@ext/markdown/elements/image/pdf/PdfImageProcessor";
import catalogVideoCaption from "@ext/markdown/elements/video/logic/catalogVideoCaption";
import isCatalogVideoPath, { isCatalogCoverPath } from "@ext/markdown/elements/video/logic/isCatalogVideoPath";
import {
	BASE_CONFIG,
	COLOR_CONFIG,
	FONT_SIZE_COEFFICIENT,
	IMAGE_SCALE_FACTOR,
	MAX_HEIGTH,
	MAX_WIDTH,
} from "@ext/pdfExport/config";
import type { NodeOptions, pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import type { Content, ContentStack, ContentText } from "pdfmake/interfaces";

const videoLabel = (path: string): ContentText => {
	const style: Partial<ContentText> = {
		fontSize: BASE_CONFIG.FONT_SIZE * 0.75,
		margin: [0, 0, 0, BASE_CONFIG.FONT_SIZE * 0.5],
	};
	if (isCatalogVideoPath(path)) return { ...style, text: catalogVideoCaption(path) };
	return {
		...style,
		text: t("editor.video.name"),
		link: path || "",
		color: COLOR_CONFIG.video.linkColor,
		decoration: "underline",
	};
};

// A cover the export cannot read leaves the video as it is without one, rather than failing the document.
const coverImage = async (cover: string, context: pdfRenderContext, options?: NodeOptions): Promise<Content[]> => {
	try {
		const { base64, size } = await PDFImageExporter.getEmbeddableImageByPath(
			new Path(cover),
			context.resourceManager,
			MAX_WIDTH,
			MAX_HEIGTH,
		);
		const width = Math.min(size.width * IMAGE_SCALE_FACTOR, options?.colWidth || MAX_WIDTH);
		return [{ image: base64, width, margin: [0, 0, 0, BASE_CONFIG.FONT_SIZE * 0.5] }];
	} catch {
		return [];
	}
};

export async function videoHandler(node: Tag, context: pdfRenderContext, options?: NodeOptions): Promise<ContentStack> {
	const { path, cover, title } = node.attributes;
	const withCover = isCatalogVideoPath(path) && isCatalogCoverPath(cover);
	return {
		stack: [
			...(withCover ? await coverImage(cover, context, options) : []),
			videoLabel(path),
			{
				text: title || "",
				margin: [0, -BASE_CONFIG.FONT_SIZE * 0.25, 0, BASE_CONFIG.FONT_SIZE * 0.5],
				fontSize: BASE_CONFIG.FONT_SIZE * FONT_SIZE_COEFFICIENT,
				italics: true,
			},
		],
		alignment: "center",
	};
}
