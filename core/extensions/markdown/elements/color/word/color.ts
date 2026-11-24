import { toWordColor } from "@ext/markdown/elements/color/word/toWordColor";
import type { WordInlineChild } from "@ext/wordExport/options/WordTypes";

export const colorWordLayout: WordInlineChild = async ({ state, tag, addOptions }) => {
	return await state.renderInline(tag, {
		...addOptions,
		color: toWordColor(tag.attributes.color) ?? addOptions.color,
	});
};
