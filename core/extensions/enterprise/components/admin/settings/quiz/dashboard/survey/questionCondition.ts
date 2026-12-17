import type { QuizStoredQuestion } from "../../types/QuizComponentTypes";

export type ConditionPart = { number: number; title: string; options: string[] };

export const questionCondition = (question: QuizStoredQuestion, questions: QuizStoredQuestion[]): ConditionPart[] => {
	if (!question.showIf?.length) return [];
	const parts: ConditionPart[] = [];
	questions.forEach((owner, index) => {
		const options = owner.answers.filter((answer) => question.showIf.includes(answer.id));
		if (options.length)
			parts.push({ number: index + 1, title: owner.title, options: options.map((option) => option.title) });
	});
	return parts;
};

export const formatCondition = (parts: ConditionPart[]): string =>
	parts.map((part) => `${part.number}. ${part.title} — ${part.options.join(" / ")}`).join("; ");
