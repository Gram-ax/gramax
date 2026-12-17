import type { CheckAnswer } from "@ext/markdown/elements/answer/types";
import type { QuizMode, StoredQuizSettings } from "@ext/quiz/models/types";
import type { QuizStoredQuestion } from "../types/QuizComponentTypes";

export type FormVersion = {
	index: number;
	hash: string;
	firstAnswerAt: Date;
	latestAt: Date;
	questions: QuizStoredQuestion[];
	settings: StoredQuizSettings | null;
};

export type FormAnswer = {
	startedAt: Date | null;
	timedOut: boolean;
	id: number;
	userMail: string;
	createdAt: Date;
	version: number;
	attemptNo: number;
	attemptsOf: number;
	score: number | null;
	successful: boolean | null;
	threshold: number | null;
	answers: CheckAnswer[];
};

export type FormData = {
	articleId: number;
	mode: QuizMode;
	versions: FormVersion[];
	latest: FormVersion;
	answers: FormAnswer[];
};

export type AttemptMode = "last" | "first" | "best" | "all";

export type KeyOverride = { questionId: string; answerIds: string[] };

export type AnswerScore = {
	score: number;
	scored: number;
	scoredTotal: number;
	ok: Record<string, boolean>;
	passed: boolean | null;
};

export type ScoredAnswer = FormAnswer & AnswerScore;
