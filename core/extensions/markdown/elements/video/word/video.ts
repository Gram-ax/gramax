import Path from "@core/FileProvider/Path/Path";
import docx from "@dynamicImports/docx";
import t from "@ext/localization/locale/translate";
import { WordImageExporter } from "@ext/markdown/elements/image/word/WordImageProcessor";
import catalogVideoCaption from "@ext/markdown/elements/video/logic/catalogVideoCaption";
import isCatalogVideoPath, { isCatalogCoverPath } from "@ext/markdown/elements/video/logic/isCatalogVideoPath";
import getWordResourceManager from "@ext/wordExport/getWordResourceManager";
import { WordFontStyles } from "@ext/wordExport/options/wordExportSettings";
import type { FileChild } from "@ext/wordExport/types";
import { escapeLinkForPatcher } from "@ext/wordExport/utils/escapeLinkForPatcher";
import type { WordBlockChild } from "../../../../wordExport/options/WordTypes";

type VideoLayoutParams = Parameters<WordBlockChild>[0];

const coverParagraphs = async (
	cover: string,
	{ addOptions, wordRenderContext }: VideoLayoutParams,
): Promise<FileChild[]> => {
	try {
		const { AlignmentType, Paragraph } = await docx();
		const resources = await getWordResourceManager(addOptions, wordRenderContext);
		const image = await WordImageExporter.getImageByPath(new Path(cover), resources, addOptions?.maxPictureWidth);
		return [
			new Paragraph({
				children: [image],
				style: WordFontStyles.picture,
				keepNext: true,
				alignment: AlignmentType.CENTER,
			}),
		];
	} catch {
		return [];
	}
};

export const videoWordLayout: WordBlockChild = async (params) => {
	const { ExternalHyperlink, Paragraph, TextRun } = await docx();
	const { tag } = params;
	const title = tag.attributes?.title;
	const path = tag.attributes?.path;
	const cover = tag.attributes?.cover;

	if (isCatalogVideoPath(path)) {
		const caption = title ? `${catalogVideoCaption(path)} — ${title}` : catalogVideoCaption(path);
		return [
			...(isCatalogCoverPath(cover) ? await coverParagraphs(cover, params) : []),
			new Paragraph({ children: [new TextRun({ text: caption })], style: WordFontStyles.videoTitle }),
		];
	}

	const videoString = t("word.video");
	const children = [
		new TextRun({
			text: title ? `${videoString}: ` : `${videoString} `,
			style: path ? WordFontStyles.link : undefined,
		}),
		new TextRun({ text: title }),
	];

	return await Promise.resolve([
		new Paragraph({
			// A video block without a url has nothing to link to: an ExternalHyperlink with an
			// empty link writes a relationship with Target="", which Word reports as damage.
			children: path ? [new ExternalHyperlink({ children, link: escapeLinkForPatcher(path) })] : children,
			style: WordFontStyles.videoTitle,
		}),
	]);
};
