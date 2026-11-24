import type { QuizCorrect } from "../question/types";

export type AnswerType =
	| "checkbox"
	| "radio"
	| "text"
	| "date"
	| "user"
	| "number"
	| "slider"
	| "scale"
	| "rating"
	| "ranking"
	| "matrix";

export type FieldWidth = "full" | "1/2" | "1/3" | "1/4";

export type FieldFormat = "any" | "email" | "phone" | "url";

export type QuizUser = { email: string; name: string };

export type AnswerValueType<T extends AnswerType> = T extends "checkbox" | "radio"
	? boolean
	: T extends "text" | "date"
		? string
		: T extends "matrix"
			? string | string[]
			: T extends "user"
				? QuizUser[]
				: T extends "number" | "slider" | "scale" | "rating" | "ranking"
					? number
					: unknown;

export interface TypedAnswer<T extends AnswerType = AnswerType> {
	id: string;
	type: T;
	value: AnswerValueType<T>;
}

export type StoredAnswer = Record<string, AnswerValueType<AnswerType>>;

export type Answer = {
	id: string;
	title: string;
	type: AnswerType;
	correct: QuizCorrect;
	showIf?: string[];
	correctPosition?: number;
	correctColumn?: string;
	label?: string;
	width?: FieldWidth;
	format?: FieldFormat;
	required?: boolean;
	placeholder?: string;
	pattern?: string;
	minLength?: number;
	maxLength?: number;
};

export type CheckAnswer = {
	questionId: string;
	answersIds: StoredAnswer;
};
