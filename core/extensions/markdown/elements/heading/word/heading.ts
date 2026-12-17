import docx from "@dynamicImports/docx";
import { generateBookmarkName } from "@ext/wordExport/generateBookmarkName";
import { HStyles } from "@ext/wordExport/options/wordExportSettings";
import type { WordBlockChild } from "../../../../wordExport/options/WordTypes";

export const headingWordLayout: WordBlockChild = async ({ state, tag, addOptions, wordRenderContext }) => {
	const { Paragraph, BookmarkStart, BookmarkEnd } = await docx();
	const bookmarkId = 1;
	const bookmarkName = generateBookmarkName(wordRenderContext.order, wordRenderContext.articleName, tag.attrs.id);

	const addOptionsWithStyle = { ...(addOptions ?? {}) };
	if (tag.attrs.level >= 5) addOptionsWithStyle.style = HStyles[tag.attrs.level];

	const headingParagraph = new Paragraph({
		children: [
			new BookmarkStart(bookmarkName, bookmarkId),
			...(await state.renderInline(tag, addOptionsWithStyle)),
			new BookmarkEnd(bookmarkId),
		],
		style: HStyles[tag.attrs.level],
	});

	return [headingParagraph];
};
