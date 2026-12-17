import type { WordBlockChild } from "../../../../wordExport/options/WordTypes";
import { nestedListLevel } from "./WordListLevel";
import { WordListRenderer } from "./WordListRenderer";

export const ulListWordLayout: WordBlockChild = async ({ state, tag, addOptions }) => {
	const reference = "bulletList";

	const level = nestedListLevel(addOptions);
	const numbering = { reference, level };

	return await WordListRenderer.renderList(state, tag, { ...addOptions, numbering });
};
