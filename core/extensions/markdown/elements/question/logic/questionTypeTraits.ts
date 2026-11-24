import type { AnswerType } from "@ext/markdown/elements/answer/types";
import type { QuestionType } from "@ext/markdown/elements/question/types";

export const hasOptions = (type: QuestionType): boolean => type === "one" || type === "many" || type === "select";

export const supportsMultiple = (type: QuestionType): boolean => type === "select" || type === "user";

export const isSignedInOnly = (type: QuestionType): boolean => type === "user";

export const supportsRange = (type: QuestionType): boolean => type === "date";

export const isNumeric = (type: QuestionType): type is "number" | "slider" => type === "number" || type === "slider";

export const hasNumberValue = (type: QuestionType): boolean => isNumeric(type) || type === "scale" || type === "rating";

export const hasOrderedAnswers = (type: QuestionType): boolean => type === "ranking" || type === "matrix";

export const hasEditableAnswers = (type: QuestionType): boolean => hasOptions(type) || hasOrderedAnswers(type);

export const hasConditionalAnswers = hasEditableAnswers;

export const isAnswerOptions = (type: QuestionType): type is "one" | "many" => type === "one" || type === "many";

export const canToggleMultiple = (type: QuestionType): boolean => isAnswerOptions(type) || supportsMultiple(type);

export const isMultiple = (type: QuestionType, multiple = false): boolean =>
	type === "many" || (supportsMultiple(type) && multiple);

export const isSingleChoice = (type: QuestionType, multiple = false): boolean =>
	type === "one" || (type === "select" && !multiple);

export const getAnswerType = (type: QuestionType, multiple = false): AnswerType => {
	switch (type) {
		case "one":
			return "radio";
		case "many":
			return "checkbox";
		case "select":
			return multiple ? "checkbox" : "radio";
		case "text":
			return "text";
		case "date":
			return "date";
		case "user":
			return "user";
		case "number":
			return "number";
		case "slider":
			return "slider";
		case "scale":
			return "scale";
		case "rating":
			return "rating";
		case "ranking":
			return "ranking";
		case "matrix":
			return "matrix";
	}
};
