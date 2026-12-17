import { getAnswerType } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import type { Question } from "@ext/markdown/elements/question/types";
import { getQuizResult } from "@ext/quiz/logic/getQuizResult";
import { restrictToVisible } from "@ext/quiz/logic/restrictToVisible";
import { STRUCTURED_SCORERS } from "@ext/quiz/logic/scoreStructured";
import type { QuizStoredQuestion } from "../types/QuizComponentTypes";
import type { AnswerScore, FormAnswer, FormVersion, KeyOverride } from "./types";

export const indexStoredQuestions = (questions: QuizStoredQuestion[]): Map<string, Question> =>
	new Map(
		questions.map((question) => [
			question.id,
			{
				...question,
				answers: Object.fromEntries(
					question.answers.map((answer) => [
						answer.id,
						{ ...answer, type: answer.type ?? getAnswerType(question.type, question.multiple) },
					]),
				),
			},
		]),
	);

const isScoredIndexed = (question: Question): boolean => {
	const scoreStructured = STRUCTURED_SCORERS[question.type];
	if (scoreStructured) return scoreStructured(question, {}, false).isCorrect !== null;
	return question.type !== "text" && Object.values(question.answers).some((answer) => answer.correct === true);
};

export const isScored = (question: QuizStoredQuestion): boolean => {
	const [indexed] = indexStoredQuestions([question]).values();
	return isScoredIndexed(indexed);
};

const indexCache = new WeakMap<QuizStoredQuestion[], Map<string, Question>>();

const indexVersion = (version: Pick<FormVersion, "questions">): Map<string, Question> => {
	const cached = indexCache.get(version.questions);
	if (cached) return cached;
	const indexed = indexStoredQuestions(version.questions);
	indexCache.set(version.questions, indexed);
	return indexed;
};

const scoredTotalCache = new WeakMap<Map<string, Question>, number>();

const countScored = (questions: Map<string, Question>): number => {
	let total = 0;
	for (const question of questions.values()) if (isScoredIndexed(question)) total++;
	return total;
};

const scoredTotalOf = (indexed: Map<string, Question>, questions: Map<string, Question>): number => {
	if (questions !== indexed) return countScored(questions);
	const cached = scoredTotalCache.get(indexed);
	if (cached !== undefined) return cached;
	const total = countScored(indexed);
	scoredTotalCache.set(indexed, total);
	return total;
};

const withOverriddenKey = (questions: Map<string, Question>, override: KeyOverride): Map<string, Question> => {
	const target = questions.get(override.questionId);
	if (!target) return questions;
	const chosen = new Set(override.answerIds);
	const patched: Question = {
		...target,
		answers: Object.fromEntries(
			Object.entries(target.answers).map(([id, answer]) => [id, { ...answer, correct: chosen.has(id) }]),
		),
	};
	return new Map(questions).set(patched.id, patched);
};

export const scoreAnswer = (
	version: Pick<FormVersion, "questions" | "settings">,
	answer: Pick<FormAnswer, "answers">,
	override?: KeyOverride,
	threshold?: number,
): AnswerScore => {
	const indexed = indexVersion(version);
	const questions = override ? withOverriddenKey(indexed, override) : indexed;
	const visible = restrictToVisible(questions, answer.answers);
	const result = getQuizResult(visible.questions, visible.answers, {
		countOfCorrectAnswers: threshold ?? version.settings?.countOfCorrectAnswers,
	});

	const correctByQuestion = new Map(result.questions.map((item) => [item.questionId, item.isCorrect === true]));
	const ok: Record<string, boolean> = {};
	for (const question of visible.questions.values()) {
		if (isScoredIndexed(question)) ok[question.id] = correctByQuestion.get(question.id) ?? false;
	}

	const hasResult = result.questions.some((item) => item.isCorrect !== null);
	const scoredTotal = scoredTotalOf(indexed, questions);

	return {
		score: result.countOfCorrectAnswers ?? 0,
		scored: Object.keys(ok).length,
		scoredTotal,
		ok,
		passed: hasResult ? result.passed === true : null,
	};
};

const EVERY_ANSWERED_CORRECT = 0;

export const scoreAnswerAt = (
	version: FormVersion,
	answer: FormAnswer,
	override: KeyOverride | undefined,
	threshold: number | null | undefined,
): AnswerScore => {
	const result = scoreAnswer(
		version,
		answer,
		override,
		(threshold === undefined ? answer.threshold : threshold) ?? EVERY_ANSWERED_CORRECT,
	);
	return answer.timedOut && !override && threshold === undefined
		? { ...result, score: answer.score ?? result.score, passed: answer.successful }
		: result;
};
