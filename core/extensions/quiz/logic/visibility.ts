import { hasConditionalAnswers, hasOptions } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import type { QuestionType } from "@ext/markdown/elements/question/types";
import { isEmptyAnswerValue } from "./isEmptyAnswerValue";

// GES has its own copy in services/core/Logic/Quiz/visibility.ts — keep both in sync.
export interface ConditionalAnswer {
	id: string;
	showIf?: string[];
	required?: boolean;
}

export interface ConditionalQuestion {
	id: string;
	type: QuestionType;
	required?: boolean;
	showIf?: string[];
	answers: ConditionalAnswer[];
}

export type SelectedByQuestion = Record<string, Record<string, unknown>>;

export interface Visibility {
	questions: Set<string>;
	answers: Set<string>;
	blockedBy: Map<string, string>;
}

type ConditionalSource = Omit<ConditionalQuestion, "answers"> & {
	answers: Record<string, ConditionalAnswer> | ConditionalAnswer[];
};

export const toConditionalQuestions = (questions: Iterable<ConditionalSource>): ConditionalQuestion[] =>
	Array.from(questions, (question) => ({
		id: question.id,
		type: question.type,
		required: question.required,
		showIf: question.showIf,
		answers: (Array.isArray(question.answers) ? question.answers : Object.values(question.answers)).map(
			(answer) => ({ id: answer.id, showIf: answer.showIf, required: answer.required }),
		),
	}));

export const isAnswerable = (visibility: Visibility, questionId: string) =>
	visibility.questions.has(questionId) && !visibility.blockedBy.has(questionId);

export const getVisibility = (questions: ConditionalQuestion[], selected: SelectedByQuestion): Visibility => {
	const visibility: Visibility = { questions: new Set(), answers: new Set(), blockedBy: new Map() };
	const ownerByAnswer = new Map<string, string>();
	const answersByQuestion = new Map<string, string[]>();

	const isChosen = (answerId: string) => {
		const questionId = ownerByAnswer.get(answerId);
		if (!questionId || !isAnswerable(visibility, questionId) || !visibility.answers.has(answerId)) return false;
		return !isEmptyAnswerValue(selected[questionId]?.[answerId]);
	};
	const isBroken = (showIf: string[]) => showIf.some((answerId) => !ownerByAnswer.has(answerId));
	const isMet = (showIf?: string[]) => !showIf?.length || (!isBroken(showIf) && showIf.some(isChosen));
	const hasChoice = (questionId: string) => (answersByQuestion.get(questionId) ?? []).some(isChosen);

	const findUnansweredParent = (answers: ConditionalAnswer[]) =>
		answers
			.flatMap((answer) => (answer.showIf && !isBroken(answer.showIf) ? answer.showIf : []))
			.map((answerId) => ownerByAnswer.get(answerId))
			.find((questionId) => questionId && visibility.questions.has(questionId) && !hasChoice(questionId));

	for (const question of questions) {
		if (isMet(question.showIf)) {
			const visibleAnswers = hasConditionalAnswers(question.type)
				? question.answers.filter((answer) => isMet(answer.showIf))
				: question.answers;
			if (visibleAnswers.length || !hasConditionalAnswers(question.type) || !question.answers.length) {
				visibility.questions.add(question.id);
				for (const answer of visibleAnswers) visibility.answers.add(answer.id);
			} else {
				const parentId = findUnansweredParent(question.answers);
				if (parentId) {
					visibility.questions.add(question.id);
					visibility.blockedBy.set(question.id, parentId);
				}
			}
		}
		// Registered after the question itself, so a reference to the same or a later question stays broken.
		if (hasOptions(question.type)) {
			for (const answer of question.answers) ownerByAnswer.set(answer.id, question.id);
		}
		answersByQuestion.set(
			question.id,
			question.answers.map((answer) => answer.id),
		);
	}

	return visibility;
};

export const pruneSelected = (
	questions: ConditionalQuestion[],
	selected: SelectedByQuestion,
	visibility: Visibility,
): SelectedByQuestion => {
	const ownerByAnswer = new Map(
		questions.flatMap((question) => question.answers.map((answer) => [answer.id, question.id] as const)),
	);
	return Object.fromEntries(
		Object.entries(selected)
			.filter(([questionId]) => isAnswerable(visibility, questionId))
			.map(([questionId, answers]) => [
				questionId,
				Object.fromEntries(
					Object.entries(answers).filter(
						([answerId]) => visibility.answers.has(answerId) && ownerByAnswer.get(answerId) === questionId,
					),
				),
			]),
	);
};

const isUnanswered = (question: ConditionalQuestion, selected: SelectedByQuestion, visibility: Visibility) => {
	const visible = question.answers.filter((answer) => visibility.answers.has(answer.id));
	const isFilled = (answer: ConditionalAnswer) => !isEmptyAnswerValue(selected[question.id]?.[answer.id]);
	if (question.type === "matrix") return !visible.every(isFilled);
	if (question.type === "text") return !visible.filter((answer) => answer.required !== false).every(isFilled);
	return !visible.filter((answer) => answer.required !== false).some(isFilled);
};

export const getUnansweredRequired = (
	questions: ConditionalQuestion[],
	selected: SelectedByQuestion,
	visibility: Visibility,
): string[] =>
	questions
		.filter((question) => question.required && isAnswerable(visibility, question.id))
		.filter((question) => isUnanswered(question, selected, visibility))
		.map((question) => question.id);
