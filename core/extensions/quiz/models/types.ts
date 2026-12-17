import type { CheckAnswer } from "@ext/markdown/elements/answer/types";
import type { QuestionResult } from "@ext/markdown/elements/question/types";

export type QuizMode = "test" | "survey";

export interface QuizRecipients {
	groups?: string[];
	users?: string[];
	emails?: string[];
	userQuestionId?: string;
}

export interface QuizSettings {
	mode?: QuizMode;
	showAnswers?: boolean;
	canRetake?: boolean;
	timeLimit?: number;
	maxAttempts?: number;
	shuffleQuestions?: boolean;
	countOfCorrectAnswers?: number;
	recipients?: QuizRecipients;
}

export type StoredQuizSettings = Pick<
	QuizSettings,
	"mode" | "recipients" | "countOfCorrectAnswers" | "canRetake" | "timeLimit" | "maxAttempts"
>;

export type QuizResult = {
	passed: boolean | null;
	countOfCorrectAnswers?: number;
	questions: QuestionResult[];
};

export type StoredQuizResult = QuizResult & {
	selectedAnswers: CheckAnswer[];
	timedOut?: boolean;
	startedAt?: string | null;
	submittedAt?: string;
	attemptsLeft?: number | null;
	score?: number | null;
};

export type QuizCheckResult = QuizResult | (StoredQuizResult & { alreadyAnswered: true });

declare module "@core/FileStructue/Item/Item" {
	interface ItemProps {
		quiz?: QuizSettings;
	}
}

export interface QuizAttemptState {
	attemptId: number;
	remainingSeconds: number;
	timeLimitSeconds: number;
	draft: CheckAnswer[];
	attemptsLeft: number | null;
}

export interface QuizSavedAnswer {
	id: number;
	answers: CheckAnswer[];
	score: number | null;
	successful: boolean | null;
	startedAt: string | null;
	submittedAt: string;
	timedOut: boolean;
}

export interface QuizLatestResponse {
	data: CheckAnswer[] | null;
	result: QuizSavedAnswer | null;
	attempt: QuizAttemptState | null;
	attemptsLeft: number | null;
}

export type QuizLatestState = QuizLatestResponse & { supportsAttempts: boolean };
export type QuizSubmissionResult = { result: QuizSavedAnswer; attemptsLeft: number | null };

export interface QuizReaderState {
	supportsAttempts: boolean;
	result: StoredQuizResult | null;
	attempt: QuizAttemptState | null;
	attemptsLeft: number | null;
}

export type QuizSubmitResponse =
	| StoredQuizResult
	| {
			alreadyAnswered: true;
			readerState: QuizReaderState;
			passed: null;
			questions: [];
	  };
