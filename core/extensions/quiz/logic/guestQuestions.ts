import type { CheckAnswer } from "@ext/markdown/elements/answer/types";
import { isSignedInOnly } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import type { Question, QuestionType } from "@ext/markdown/elements/question/types";

export const optionalForGuest = <T extends { type: QuestionType; required?: boolean }>(question: T): T =>
	isSignedInOnly(question.type) ? { ...question, required: false } : question;

export const restrictToGuest = (
	questions: ReadonlyMap<string, Question>,
	answers: readonly CheckAnswer[],
): { questions: Map<string, Question>; answers: CheckAnswer[] } => ({
	questions: new Map(Array.from(questions, ([id, question]) => [id, optionalForGuest(question)])),
	answers: answers.filter((answer) => {
		const question = questions.get(answer.questionId);
		return !question || !isSignedInOnly(question.type);
	}),
});
