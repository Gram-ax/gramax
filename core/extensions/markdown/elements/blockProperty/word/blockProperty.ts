import { readChildren } from "@ext/markdown/core/render/logic/readContent";
import type { WordBlockChild } from "../../../../wordExport/options/WordTypes";

export const blockPropertyWordLayout: WordBlockChild = async ({ state, tag, addOptions }) => {
	const children = readChildren(tag);
	const results = await Promise.all(
		children.map((child) =>
			state.renderBlock(child, {
				...addOptions,
			}),
		),
	);

	return results.flat();
};
