import { editName } from "@ext/markdown/elements/question/consts";
import { keepFirstCorrect } from "@ext/markdown/elements/question/edit/logic/keepFirstCorrect";
import {
	canToggleMultiple,
	getAnswerType,
	hasOptions,
	isAnswerOptions,
} from "@ext/markdown/elements/question/logic/questionTypeTraits";
import type { QuestionType, QuizCorrect } from "@ext/markdown/elements/question/types";
import { findParentNode, type RawCommands } from "@tiptap/core";

export const setQuestionMultiple: RawCommands["setQuestionMultiple"] =
	(multiple: boolean) =>
	({ commands }) =>
		commands.command(({ tr, dispatch }) => {
			const parent = findParentNode((node) => node.type.name === editName)(tr.selection);
			if (!parent) return false;
			const type = parent.node.attrs.type as QuestionType;
			if (!canToggleMultiple(type)) return false;

			// Answer options keep the old markdown types: "one" is single choice, "many" is multiple.
			const nextType: QuestionType = isAnswerOptions(type) ? (multiple ? "many" : "one") : type;
			if (nextType !== type) tr.setNodeAttribute(parent.pos, "type", nextType);
			else tr.setNodeAttribute(parent.pos, "multiple", multiple);

			if (hasOptions(nextType)) {
				const answerType = getAnswerType(nextType, multiple);
				const answers: { pos: number; correct: QuizCorrect }[] = [];
				parent.node.content.forEach((child, offset) => {
					if (child.type.name === "questionAnswer")
						answers.push({ pos: parent.pos + 1 + offset, correct: child.attrs.correct });
				});
				const corrects = multiple
					? answers.map((a) => a.correct)
					: keepFirstCorrect(answers.map((a) => a.correct));
				answers.forEach((answer, i) => {
					tr.setNodeAttribute(answer.pos, "type", answerType);
					tr.setNodeAttribute(answer.pos, "correct", corrects[i]);
				});
			}

			dispatch?.(tr);
			return true;
		});
