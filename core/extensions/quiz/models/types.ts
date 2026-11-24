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
	shuffleQuestions?: boolean;
	countOfCorrectAnswers?: number;
	recipients?: QuizRecipients;
}

export type StoredQuizSettings = Pick<QuizSettings, "mode" | "recipients" | "countOfCorrectAnswers">;

export type QuizResult = {
	passed: boolean;
	countOfCorrectAnswers?: number;
	questions: QuestionResult[];
};

export type StoredQuizResult = QuizResult & {
	selectedAnswers: CheckAnswer[];
};

declare module "@core/FileStructue/Item/Item" {
	interface ItemProps {
		quiz?: QuizSettings;
	}
}
