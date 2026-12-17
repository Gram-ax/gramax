import { canToggleMultiple, isMultiple, supportsRange } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import type { QuestionType } from "@ext/markdown/elements/question/types";
import type { Node } from "@tiptap/pm/model";
import type { Editor } from "@tiptap/react";
import { type MenuType, toMenuType, toQuestionType } from "../logic/questionTypeMenu";

type Chain = ReturnType<Editor["chain"]>;

interface QuestionTypeControlsOptions {
	node: Node;
	editor: Editor;
	getPos: () => number;
	focusOnSelect: boolean;
}

export const getQuestionTypeControls = ({ node, editor, getPos, focusOnSelect }: QuestionTypeControlsOptions) => {
	const type = node.attrs.type as QuestionType;
	const multiple = isMultiple(type, node.attrs.multiple);
	const range = !!node.attrs.range;

	const selectType = (value: MenuType) => {
		if (editor.isDestroyed || value === toMenuType(type)) return;
		const chain = focusOnSelect
			? editor.chain().focus(getPos() + 1)
			: editor.chain().setTextSelection(getPos() + 2);
		chain.setQuestionType(toQuestionType(value)).run();
	};

	const toggle = (apply: (chain: Chain) => Chain) => {
		if (editor.isDestroyed) return;
		apply(editor.chain().setTextSelection(getPos() + 2)).run();
	};

	return {
		type,
		menuType: toMenuType(type),
		multiple,
		range,
		canToggleMultiple: canToggleMultiple(type),
		canToggleRange: supportsRange(type),
		selectType,
		setMultiple: (next: boolean) => toggle((chain) => chain.setQuestionMultiple(next)),
		setRange: (next: boolean) => toggle((chain) => chain.setQuestionRange(next)),
	};
};
