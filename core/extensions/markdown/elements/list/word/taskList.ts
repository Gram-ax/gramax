import { TASK_LIST_REFERENCE } from "@ext/wordExport/lists/numberingReferences";
import type { WordBlockChild } from "../../../../wordExport/options/WordTypes";
import { nestedListLevel } from "./WordListLevel";
import { WordListRenderer } from "./WordListRenderer";

export const taskListWordLayout: WordBlockChild = async ({ state, tag, addOptions }) => {
	const reference = TASK_LIST_REFERENCE;

	const level = nestedListLevel(addOptions);
	const numbering = { reference, level };

	return await WordListRenderer.renderList(state, tag, { numbering, ...addOptions });
};
