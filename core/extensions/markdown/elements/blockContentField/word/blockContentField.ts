import { isTextNode, readChildren } from "@ext/markdown/core/render/logic/readContent";
import type { WordBlockChild } from "../../../../wordExport/options/WordTypes";

export const blockContentFieldWordLayout: WordBlockChild = async ({ state, tag, addOptions }) => {
	const results = await Promise.all(
		readChildren(tag)
			.filter((child) => !isTextNode(child))
			.map((child) =>
				state.renderBlock(child, {
					...addOptions,
				}),
			),
	);

	return results.flat();
};
