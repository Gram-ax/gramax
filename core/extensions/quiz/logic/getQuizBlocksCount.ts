import type { Answer } from "@ext/markdown/elements/answer/types";
import { editName } from "@ext/markdown/elements/question/consts";
import { pickSettings, QUESTION_SETTING_KEYS } from "@ext/markdown/elements/question/logic/questionAttrs";
import type { Question } from "@ext/markdown/elements/question/types";
import { isAnswersCorrect } from "@ext/quiz/logic/isAnswersCorrect";
import type { JSONContent } from "@tiptap/react";

export const isQuizArticle = (node: JSONContent): boolean => {
	if (!node) return false;

	if (node.type === editName) {
		return true;
	}

	if (node.content) {
		return node.content.some(isQuizArticle);
	}

	return false;
};

const toAnswers = (question: JSONContent): Record<string, Answer> => {
	const { type, correctOrder, rankCount } = question.attrs;
	const answers = (question.content ?? []).filter((child) => child.type === "questionAnswer");
	return Object.fromEntries(
		answers.map((answer, index) => {
			const position = index + 1;
			const derivedPosition =
				type === "ranking" && correctOrder && position <= (rankCount ?? position) ? position : undefined;
			return [
				answer.attrs.answerId,
				{
					id: answer.attrs.answerId,
					title: "",
					type: answer.attrs.type,
					correct: answer.attrs.correct,
					correctPosition: derivedPosition ?? answer.attrs.correctPosition ?? undefined,
					correctColumn: answer.attrs.correctColumn ?? undefined,
				},
			];
		}),
	);
};

const toQuestion = (node: JSONContent): Question => {
	const settings = Object.fromEntries(QUESTION_SETTING_KEYS.map((key) => [key, node.attrs[key] ?? null]));
	return {
		id: node.attrs.id,
		title: "",
		type: node.attrs.type,
		multiple: node.attrs.multiple,
		...pickSettings(settings),
		answers: toAnswers(node),
	};
};

const isScoredQuestion = (node: JSONContent): boolean => {
	const question = toQuestion(node);
	const [result] = isAnswersCorrect(new Map([[question.id, question]]), [
		{ questionId: question.id, answersIds: {} },
	]);
	return result.isCorrect !== null;
};

export const getQuizBlocksCount = (node: JSONContent): number => {
	if (!node) return 0;

	if (node.type === editName) return isScoredQuestion(node) ? 1 : 0;

	if (node.content) {
		return node.content.reduce((acc, child) => acc + getQuizBlocksCount(child), 0);
	}

	return 0;
};
