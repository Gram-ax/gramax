import type {
	QuizStoredQuestion,
	QuizTestData,
} from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import type { StoredAnswer } from "@ext/markdown/elements/answer/types";
import { getAnswerType } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import type { Question, QuestionResult } from "@ext/markdown/elements/question/types";
import { isAnswersCorrect } from "@ext/quiz/logic/isAnswersCorrect";
import { isEmptyAnswerValue } from "@ext/quiz/logic/isEmptyAnswerValue";
import { getVisibility, isAnswerable, toConditionalQuestions, type Visibility } from "@ext/quiz/logic/visibility";
import { useMemo } from "react";

const toScorableQuestion = (question: QuizStoredQuestion, visibility: Visibility): Question => {
	const type = getAnswerType(question.type, question.multiple);
	return {
		...question,
		answers: Object.fromEntries(
			question.answers
				.filter((answer) => visibility.answers.has(answer.id))
				.map((answer) => [answer.id, { ...answer, type }]),
		),
	};
};

export const hasAnswer = (values: StoredAnswer | undefined) =>
	Object.values(values ?? {}).some((value) => !isEmptyAnswerValue(value));

export const useAttemptResults = (data: QuizTestData, scored: boolean) => {
	const { questions } = data;

	const valuesOf = useMemo(
		() => new Map<string, StoredAnswer>(data.answers.map((answer) => [answer.questionId, answer.answersIds])),
		[data.answers],
	);

	const visibility = useMemo(
		() => getVisibility(toConditionalQuestions(questions), Object.fromEntries(valuesOf)),
		[questions, valuesOf],
	);

	const shownQuestions = useMemo(
		() => questions.filter((question) => isAnswerable(visibility, question.id)),
		[questions, visibility],
	);

	const results = useMemo(() => {
		if (!scored) return new Map<string, QuestionResult>();
		const scorable = new Map(
			shownQuestions.map((question) => [question.id, toScorableQuestion(question, visibility)]),
		);
		const answers = shownQuestions.map((question) => ({
			questionId: question.id,
			answersIds: Object.fromEntries(
				Object.entries(valuesOf.get(question.id) ?? {}).filter(([answerId]) =>
					visibility.answers.has(answerId),
				),
			),
		}));
		return new Map(
			isAnswersCorrect(scorable, answers, { includeCorrectAnswersIds: true }).map((result) => [
				result.questionId,
				result,
			]),
		);
	}, [scored, shownQuestions, valuesOf, visibility]);

	return { questions, shownQuestions, visibility, valuesOf, results };
};
