import generateUniqueID from "@core/utils/generateUniqueID";
import { findParentNode, type RawCommands } from "@tiptap/core";
import { editName } from "../../../consts";
import { getDefaultMatrixColumns } from "../../../logic/matrixColumns";
import { QUESTION_SETTING_KEYS } from "../../../logic/questionAttrs";
import { getAnswerType, hasEditableAnswers, supportsMultiple, supportsRange } from "../../../logic/questionTypeTraits";
import { getSchemaKeys } from "../../../logic/settingsSchema";
import type { QuestionType } from "../../../types";

const ANSWER_CORRECT_ATTRS = ["correct", "correctPosition", "correctColumn"] as const;

export const setQuestionType: RawCommands["setQuestionType"] =
	(type: QuestionType) =>
	({ commands }) => {
		return commands.command(({ tr, dispatch, editor }) => {
			const parentNode = findParentNode((node) => node.type.name === editName)(tr.selection);
			if (!parentNode) return false;
			const pos = parentNode.pos;
			const multiple = supportsMultiple(type) ? !!parentNode.node.attrs.multiple : false;

			const compatible = getSchemaKeys(type);
			for (const key of QUESTION_SETTING_KEYS) {
				if (!compatible.has(key)) tr.setNodeAttribute(pos, key, null);
			}
			tr.setNodeAttribute(pos, "type", type);
			tr.setNodeAttribute(pos, "multiple", multiple);
			if (!supportsRange(type)) tr.setNodeAttribute(pos, "range", false);
			if (type === "matrix") tr.setNodeAttribute(pos, "columns", getDefaultMatrixColumns());

			if (hasEditableAnswers(type)) {
				parentNode.node.content.forEach((node, offset) => {
					if (node.type.name !== "questionAnswer") return;
					tr.setNodeAttribute(pos + offset + 1, "type", getAnswerType(type, multiple));
					for (const attr of ANSWER_CORRECT_ATTRS) tr.setNodeAttribute(pos + offset + 1, attr, null);
				});
			} else {
				let startPosOfAnswers: number;

				parentNode.node.content.forEach((answer, offset) => {
					if (answer.type.name !== "questionAnswer" || startPosOfAnswers) return;
					startPosOfAnswers = pos + offset + 1;
				});

				if (startPosOfAnswers) {
					const questionAnswer = editor.schema.nodes.questionAnswer.create(
						{
							answerId: generateUniqueID(),
							correct: null,
							type: getAnswerType(type),
							questionId: parentNode.node.attrs.id,
						},
						[editor.schema.nodes.paragraph.create()],
					);

					tr.replaceRangeWith(startPosOfAnswers, pos + parentNode.node.nodeSize - 1, questionAnswer);
				}
			}

			dispatch?.(tr);
			return true;
		});
	};
