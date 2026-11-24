import type { CheckAnswer, StoredAnswer } from "@ext/markdown/elements/answer/types";
import type { Question } from "@ext/markdown/elements/question/types";
import {
	getUnansweredRequired,
	getVisibility,
	isAnswerable,
	pruneSelected,
	type SelectedByQuestion,
	toConditionalQuestions,
} from "@ext/quiz/logic/visibility";

// GES has its own copy in services/core/Logic/Quiz/restrictToVisible.ts — keep both in sync.
const evaluate = (questions: ReadonlyMap<string, Question>, answers: readonly CheckAnswer[]) => {
	const conditional = toConditionalQuestions(questions.values());
	const selected: SelectedByQuestion = Object.fromEntries(
		answers.map((answer) => [answer.questionId, answer.answersIds]),
	);
	return { conditional, selected, visibility: getVisibility(conditional, selected) };
};

export const findUnansweredRequired = (
	questions: ReadonlyMap<string, Question>,
	answers: readonly CheckAnswer[],
): string[] => {
	const { conditional, selected, visibility } = evaluate(questions, answers);
	return getUnansweredRequired(conditional, selected, visibility);
};

export class RequiredAnswersMissingError extends Error {
	constructor(public readonly questionIds: string[]) {
		super(`Required questions are not answered: ${questionIds.join(", ")}`);
	}
}

export const assertRequiredAnswered = (
	questions: ReadonlyMap<string, Question>,
	answers: readonly CheckAnswer[],
): void => {
	const missing = findUnansweredRequired(questions, answers);
	if (missing.length) throw new RequiredAnswersMissingError(missing);
};

export const restrictToVisible = (
	questions: ReadonlyMap<string, Question>,
	answers: readonly CheckAnswer[],
): { questions: Map<string, Question>; answers: CheckAnswer[] } => {
	const { conditional, selected, visibility } = evaluate(questions, answers);
	const pruned = pruneSelected(conditional, selected, visibility);
	const visibleQuestions = new Map<string, Question>(
		[...questions.values()]
			.filter((question) => isAnswerable(visibility, question.id))
			.map((question) => [
				question.id,
				{
					...question,
					answers: Object.fromEntries(
						Object.entries(question.answers).filter(([, answer]) => visibility.answers.has(answer.id)),
					),
				},
			]),
	);

	return {
		questions: visibleQuestions,
		answers: Object.entries(pruned).map(([questionId, answersIds]) => ({
			questionId,
			answersIds: answersIds as StoredAnswer,
		})),
	};
};
