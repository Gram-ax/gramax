import { editName as questionEditName } from "@ext/markdown/elements/question/consts";
import type { RawCommands } from "@tiptap/core";
import { editName } from "../../../consts";

const CORRECT_ATTRS: Record<string, string[]> = {
	[questionEditName]: ["correctValue", "tolerance", "correctMax", "correctOrder"],
	[editName]: ["correct", "correctPosition", "correctColumn"],
};

export const clearAnswersCorrect: RawCommands["clearAnswersCorrect"] =
	() =>
	({ tr }) => {
		let cleared = false;
		tr.doc.descendants((node, pos) => {
			for (const attr of CORRECT_ATTRS[node.type.name] ?? []) {
				if (node.attrs[attr] == null) continue;
				tr.setNodeAttribute(pos, attr, null);
				cleared = true;
			}
			return node.type.name !== editName;
		});
		return cleared;
	};
