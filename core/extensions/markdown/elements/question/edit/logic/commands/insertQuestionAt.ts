import type { RawCommands } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { editName } from "../../../consts";
import type { QuestionType } from "../../../types";
import { createQuestionNode } from "../createQuestionNode";

export const insertQuestionAt: RawCommands["insertQuestionAt"] =
	(pos: number, type: QuestionType) =>
	({ tr, dispatch, editor }) => {
		const resolved = tr.doc.resolve(pos);
		if (!resolved.parent.canReplaceWith(resolved.index(), resolved.index(), editor.schema.nodes[editName]))
			return false;

		if (dispatch) {
			tr.insert(pos, createQuestionNode(editor.schema, type));
			tr.setSelection(TextSelection.create(tr.doc, pos + 2)).scrollIntoView();
		}
		return true;
	};
