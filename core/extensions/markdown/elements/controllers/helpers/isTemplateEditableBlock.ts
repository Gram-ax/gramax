import { editName as BLOCK_FIELD } from "@ext/markdown/elements/blockContentField/consts";
import { editName as BLOCK_PROPERTY } from "@ext/markdown/elements/blockProperty/consts";
import { findParentNode } from "@tiptap/core";
import type { Selection } from "@tiptap/pm/state";

const isTemplateEditableBlock = (selection: Selection) => {
	const blockField = findParentNode((node) => node.type.name === BLOCK_FIELD || node.type.name === BLOCK_PROPERTY)(
		selection,
	);

	if (blockField) {
		return selection.from >= blockField.start && selection.to <= blockField.start + blockField.node.content.size;
	}

	return false;
};

export default isTemplateEditableBlock;
