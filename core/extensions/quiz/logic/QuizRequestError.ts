import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";

export const quizServerErrorCodes = [
	"attempts-exhausted",
	"attempt-closed",
	"version-changed",
	"snapshot-conflict",
	"attempt-inaccessible",
	"attempt-not-timed",
	"attempt-required",
	"invalid-answers",
	"required-answers-missing",
] as const;

export const quizRequestErrorCodes = [
	...quizServerErrorCodes,
	"unsupported",
	"offline",
	"unavailable",
	"unauthorized",
	"malformed",
	"invalid",
	"not-configured",
] as const;
export type QuizRequestErrorCode = (typeof quizRequestErrorCodes)[number];

export class QuizRequestError extends DefaultError {
	constructor(
		readonly code: QuizRequestErrorCode,
		cause?: Error,
	) {
		super(t(`editor.question.attempt-errors.${code}`), cause, { quizCode: code });
	}
}
