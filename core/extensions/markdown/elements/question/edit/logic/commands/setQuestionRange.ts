import { editName } from "@ext/markdown/elements/question/consts";
import { supportsRange } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import { findParentNode, type RawCommands } from "@tiptap/core";

export const setQuestionRange: RawCommands["setQuestionRange"] =
	(range: boolean) =>
	({ commands }) =>
		commands.command(({ tr, dispatch }) => {
			const parent = findParentNode((node) => node.type.name === editName)(tr.selection);
			if (!parent || !supportsRange(parent.node.attrs.type)) return false;
			tr.setNodeAttribute(parent.pos, "range", range);
			dispatch?.(tr);
			return true;
		});
