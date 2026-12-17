import type { FormData } from "../../analytics/types";
import type { QuizStoredQuestion } from "../../types/QuizComponentTypes";
import type { QuestionOption } from "./QuestionSelect";

export const numberedOptions = (
	questions: QuizStoredQuestion[],
	numberOf: (question: QuizStoredQuestion) => number,
): QuestionOption[] =>
	questions.map((question) => ({ value: question.id, label: `${numberOf(question)}. ${question.title}` }));

export const questionNumberOf = (data: FormData) => (id: string) =>
	data.latest.questions.findIndex((question) => question.id === id) + 1;
