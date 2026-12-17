import docx from "@dynamicImports/docx";
import { readChildren } from "@ext/markdown/core/render/logic/readContent";
import { imageWordLayout } from "@ext/markdown/elements/image/word/image";
import type { JSONContent } from "@tiptap/core";
import type { WordBlockChild } from "../../../../wordExport/options/WordTypes";

export const paragraphWordLayout: WordBlockChild = async ({ state, tag, addOptions, wordRenderContext }) => {
	const { Bookmark, Paragraph } = await docx();
	const children = readChildren(tag);
	const tagChild = children[0] as JSONContent;
	if (tagChild?.type === "Image" || tagChild?.type === "image")
		return imageWordLayout(tagChild, addOptions, wordRenderContext);

	const attrs = tag.attrs;
	return [
		new Paragraph({
			children: [
				...(attrs.id ? [new Bookmark({ id: attrs.id, children: [] })] : []),
				...(await state.renderInline(tag, addOptions)),
			],
			...addOptions,
		}),
	];
};
