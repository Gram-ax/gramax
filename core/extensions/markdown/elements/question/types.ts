import type { Answer, TypedAnswer } from "@ext/markdown/elements/answer/types";
import type { SelectedAnswer } from "./render/logic/QuestionsStore";

export type QuestionType =
	| "many"
	| "one"
	| "text"
	| "select"
	| "date"
	| "user"
	| "number"
	| "slider"
	| "scale"
	| "rating"
	| "ranking"
	| "matrix";

export interface MatrixColumn {
	id: string;
	title: string;
}

export interface NumericSettings {
	min?: number;
	max?: number;
	step?: number;
	unit?: string;
}

export interface NumericCorrect {
	correctValue?: number;
	tolerance?: number;
}

export interface QuestionSettings extends NumericSettings, NumericCorrect {
	placeholder?: string;
	initial?: number;
	correctMax?: number;
	minLabel?: string;
	maxLabel?: string;
	preset?: "nps";
	icon?: string;
	rankCount?: number;
	shuffle?: boolean;
	pinned?: boolean;
	correctOrder?: boolean;
	notApplicable?: boolean;
	minPerRow?: number;
	maxPerRow?: number;
	columns?: MatrixColumn[];
}

export type Question = QuestionSettings & {
	id: string;
	title: string;
	type: QuestionType;
	answers: Record<string, Answer>;
	required?: boolean;
	multiple?: boolean;
	range?: boolean;
	showIf?: string[];
};

export type SavedQuestion = {
	id: string;
	answers: TypedAnswer[];
};

export type QuizCorrect = boolean | null;

export type QuestionLocalStorageData = Record<string, Record<string, SelectedAnswer>>;

export type QuestionResult = {
	questionId: string;
	isCorrect: QuizCorrect;
	correctAnswersIds?: string[];
	correctValue?: number;
	correctValues?: Record<string, number | string>;
};
