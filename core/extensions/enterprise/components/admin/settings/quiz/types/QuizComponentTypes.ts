import type { AnswerType, CheckAnswer, FieldFormat, StoredAnswer } from "@ext/markdown/elements/answer/types";
import type { QuestionSettings, QuestionType, QuizCorrect } from "@ext/markdown/elements/question/types";
import type { QuizMode, StoredQuizSettings } from "@ext/quiz/models/types";
import type { RawQuizTestData } from "../logic/normalizeQuizTestData";

export type QuizAnswer = {
	id: string;
	test_id: number;
	user_mail: string;
	score: number;
	successful: boolean | null;
	answers: CheckAnswer[];
	created_at: Date;
};

export type QuizTestData = {
	answers: { answersIds: StoredAnswer; questionId: string }[];
	questions: QuizStoredQuestion[];
};

export type QuizAttemptData = QuizTestData & {
	createdAt: Date | null;
	startedAt: Date | null;
	timedOut: boolean;
	successful: boolean | null;
	score: number | null;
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

export type QuizAnswerCreate = Omit<QuizAnswer, "created_at" | "id" | "score" | "successful"> & { attemptId?: number };

export type SearchedAnsweredUsers = {
	user_mail: string;
};

export type QuizTest = {
	started_at: Date | null;
	timed_out: boolean;
	id: number;
	test_id: number;
	test_title: string;
	score: number | null;
	successful: boolean | null;
	questions_count: number;
	scored_count: number;
	questions_hash: string;
	article_id: number;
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
	catalogName: string;
	articlePath: string;
	questionsCount: number;
	questions: QuizStoredQuestion[];
	settings: StoredQuizSettings;
};

export type QuizResultFilter = "passed" | "failed" | "none" | "timed_out";

export type QuizFormVersionSummary = {
	hash: string;
	firstAnswerAt: string;
	latestAt: string;
	technicalVersions: number;
	questionsCount: number;
	answers: number;
	participants: number;
	passRate?: number;
	avgScore?: number;
	lastAnswerAt: string | null;
};

export type QuizFormSummary = {
	articleId: number;
	title: string;
	catalogName: string | null;
	articlePath: string | null;
	mode: QuizMode;
	questionsCount: number;
	answers: number;
	participants: number;
	lastAnswerAt: string | null;
	passRate?: number;
	avgScore?: number;
	versions: QuizFormVersionSummary[];
};

type QuizFormAnswerVersion = {
	hash: string;
	firstAnswerAt: string;
	latestAt: string;
	questions: RawQuizTestData["questions"];
	settings: StoredQuizSettings | null;
};

export type QuizFormAnswerItem = {
	startedAt?: string | null;
	timedOut?: boolean;
	id: number;
	userMail: string;
	createdAt: string;
	hash: string;
	score: number | null;
	successful: boolean | null;
	threshold: number | null;
	answers: RawQuizTestData["answers"];
	attemptNo: number;
	attemptsOf: number;
};

export type QuizFormAnswers = {
	versions: QuizFormAnswerVersion[];
	answers: QuizFormAnswerItem[];
};

export type QuizDetailedTest = QuizTest & {
	answers: QuizAnswer[];
};

export type SearchedAnsweredUsersResponse = {
	data: SearchedAnsweredUsers[];
	total: number;
};
