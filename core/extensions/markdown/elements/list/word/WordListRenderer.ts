import { isTextNode, readChildren } from "@ext/markdown/core/render/logic/readContent";
import type { FileChild } from "@ext/wordExport/types";
import type { JSONContent } from "@tiptap/core";
import type { IParagraphOptions } from "docx";
import type { AddOptionsWord } from "../../../../wordExport/options/WordTypes";
import type { WordSerializerState } from "../../../../wordExport/WordExportState";

export class WordListRenderer {
	static async renderList(
		state: WordSerializerState,
		tag: JSONContent,
		addOption?: IParagraphOptions,
	): Promise<FileChild[]> {
		const children = readChildren(tag);
		return (
			await Promise.all(
				children.map(async (child) => {
					if (!child || isTextNode(child)) return;
					return await WordListRenderer._getRenderedBlock(state, child, addOption);
				}),
			)
		)
			.flat()
			.filter((val) => val);
	}

	private static async _getRenderedBlock(
		state: WordSerializerState,
		child: JSONContent,
		addOption: IParagraphOptions,
	): Promise<FileChild[]> {
		return (await state.renderBlock(child, addOption as AddOptionsWord)).flat();
	}
}
