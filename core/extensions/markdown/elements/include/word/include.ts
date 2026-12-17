import { readChildren } from "@ext/markdown/core/render/logic/readContent";
import type { JSONContent } from "@tiptap/core";
import type { WordBlockChild } from "../../../../wordExport/options/WordTypes";

export const includeWordLayout: WordBlockChild = async ({ state, tag }) => {
	return (await Promise.all(readChildren(tag).map((child) => state.renderBlock(child as JSONContent)))).flat();
};
