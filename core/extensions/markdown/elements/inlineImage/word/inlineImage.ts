import Path from "@core/FileProvider/Path/Path";
import type ResourceManager from "@core/Resource/ResourceManager";
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import type { Tag } from "@ext/markdown/core/render/logic/Markdoc";
import { WordImageExporter } from "@ext/markdown/elements/image/word/WordImageProcessor";
import { errorWordInlineLayout } from "@ext/wordExport/error";
import type { WordInlineChild } from "@ext/wordExport/options/WordTypes";
import { imageString } from "@ext/wordExport/options/wordExportSettings";
import type { JSONContent } from "@tiptap/core";

export const renderInlineImageWordLayout: WordInlineChild = async ({ tag, wordRenderContext }) => {
	return imageWordLayout(tag, wordRenderContext.parserContext, wordRenderContext.resourceManager);
};

const MAX_HEIGHT = 28; // inline-image-height(1.7em) in px

const calculateInlineImageSize = (originalWidth: number, originalHeight: number, maxHeight: number = MAX_HEIGHT) => {
	if (originalHeight <= maxHeight) {
		return {
			width: originalWidth,
			height: originalHeight,
		};
	}

	const scale = maxHeight / originalHeight;
	const scaledWidth = Math.round(originalWidth * scale);

	return {
		calculatedWidth: scaledWidth,
		calculatedHeight: maxHeight,
	};
};

const imageWordLayout = async (
	tag: Tag | JSONContent,
	parserContext: ParserContext,
	resourceManager: ResourceManager,
) => {
	try {
		const attrs = "attributes" in tag ? tag.attributes : tag.attrs;
		const originalWidth = parseFloat(attrs.width) || 100;
		const originalHeight = parseFloat(attrs.height) || 100;

		const { calculatedWidth, calculatedHeight } = calculateInlineImageSize(originalWidth, originalHeight);

		return [
			await WordImageExporter.getImageByPath(
				new Path(attrs.src),
				resourceManager,
				calculatedWidth,
				calculatedHeight,
			),
		];
	} catch {
		return errorWordInlineLayout(imageString(parserContext.getLanguage()), parserContext.getLanguage());
	}
};
