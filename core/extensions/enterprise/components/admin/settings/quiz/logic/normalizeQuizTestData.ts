import type {
	QuizAttemptData,
	QuizTestAnswerData,
	QuizTestData,
} from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import type { StoredAnswer } from "@ext/markdown/elements/answer/types";
import type { QuestionType } from "@ext/markdown/elements/question/types";

type QuizTestQuestion = QuizTestData["questions"][number];

export type RawQuizTestData = {
	answers: { answersIds: StoredAnswer | string[]; questionId: string }[];
	questions: (Omit<QuizTestQuestion, "type"> & { type?: QuestionType })[];
};

export const toStoredAnswer = (answersIds: StoredAnswer | string[]): StoredAnswer =>
	Array.isArray(answersIds) ? Object.fromEntries(answersIds.map((id) => [id, true])) : answersIds;

const inferQuestionType = (answers: QuizTestAnswerData[]): QuestionType =>
	answers.filter((answer) => answer.correct).length > 1 ? "many" : "one";

export const normalizeQuestion = (question: RawQuizTestData["questions"][number]): QuizTestQuestion => ({
	...question,
	type: question.type ?? inferQuestionType(question.answers),
});

export const normalizeQuizTestData = ({ answers, questions }: RawQuizTestData): QuizTestData => ({
	answers: answers?.map(({ questionId, answersIds }) => ({ questionId, answersIds: toStoredAnswer(answersIds) })),
	questions: questions?.map(normalizeQuestion),
});

export type RawQuizAttemptData = RawQuizTestData & {
	created_at?: string | null;
	started_at?: string | null;
	timed_out?: boolean;
	successful?: boolean | null;
	score?: number | null;
};

export const normalizeQuizAttemptData = (row: RawQuizAttemptData): QuizAttemptData => ({
	...normalizeQuizTestData(row),
	createdAt: row.created_at ? new Date(row.created_at) : null,
	startedAt: row.started_at ? new Date(row.started_at) : null,
	timedOut: row.timed_out ?? false,
	successful: row.successful ?? null,
	score: row.score ?? null,
});
