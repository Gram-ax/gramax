import type { AnswerType, CheckAnswer, FieldFormat, StoredAnswer } from "@ext/markdown/elements/answer/types";
import type { QuestionSettings, QuestionType, QuizCorrect } from "@ext/markdown/elements/question/types";
import type { QuizMode, StoredQuizSettings } from "@ext/quiz/models/types";

export type QuizAnswer = {
	id: string;
	test_id: number;
	user_mail: string;
	score: number;
	successful: boolean;
	answers: CheckAnswer[];
	created_at: Date;
};

export type QuizTestData = {
	answers: { answersIds: StoredAnswer; questionId: string }[];
	questions: QuizStoredQuestion[];
};

export type QuizTestAnswerData = {
	id: string;
	title: string;
	correct: QuizCorrect;
	showIf?: string[];
	correctPosition?: number;
	correctColumn?: string;
	type?: AnswerType;
	label?: string;
	format?: FieldFormat;
	required?: boolean;
};

export type QuizAnswerCreate = Omit<QuizAnswer, "created_at" | "id" | "score" | "successful">;

export type SearchedQuizTest = {
	id: string;
	title: string;
};

export type SearchedAnsweredUsers = {
	user_mail: string;
};

export type QuizTest = {
	id: number;
	test_id: number;
	test_title: string;
	score: number;
	successful: boolean;
	questions_count: number;
	test_mode: QuizMode | null;
	user_mail: string;
	test_version: string;
	test_version_date: string;
	created_at: Date;
};

export type QuizStoredQuestion = QuestionSettings & {
	id: string;
	title: string;
	type: QuestionType;
	required?: boolean;
	multiple?: boolean;
	showIf?: string[];
	answers: QuizTestAnswerData[];
};

export type QuizTestCreate = {
	id: number;
	title: string;
	articleId: number;
	questionsCount: number;
	questions: QuizStoredQuestion[];
	settings: StoredQuizSettings;
};

export type QuizDetailedTest = QuizTest & {
	answers: QuizAnswer[];
};

export type SearchedQuizTestResponse = {
	data: SearchedQuizTest[];
	total: number;
};

export type SearchedAnsweredUsersResponse = {
	data: SearchedAnsweredUsers[];
	total: number;
};
