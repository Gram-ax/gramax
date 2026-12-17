import resolveModule from "@app/resolveModule/frontend";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type Url from "@core-ui/ApiServices/Types/Url";
import { QuizRequestError, type QuizRequestErrorCode, quizRequestErrorCodes } from "@ext/quiz/logic/QuizRequestError";
import { quizAnswersSchema, quizAttemptSchema } from "@ext/quiz/logic/quizResponseSchemas";
import type { QuizReaderState, QuizSubmitResponse } from "@ext/quiz/models/types";
import { z } from "zod";

export const getQuizRequestErrorCode = (error: unknown): QuizRequestErrorCode | null => {
	if (!error || typeof error !== "object" || !("props" in error)) return null;
	const props = error.props;
	if (!props || typeof props !== "object" || !("quizCode" in props)) return null;
	return quizRequestErrorCodes.find((code) => code === props.quizCode) ?? null;
};
export const isAttemptConflict = (code: QuizRequestErrorCode | null) =>
	code === "attempt-closed" || code === "version-changed" || code === "attempts-exhausted";

const resultSchema = z.object({
	passed: z.boolean().nullable(),
	countOfCorrectAnswers: z.number().optional(),
	questions: z.array(
		z.object({
			questionId: z.string(),
			isCorrect: z.boolean().nullable(),
			correctAnswersIds: z.array(z.string()).optional(),
			correctValue: z.number().optional(),
			correctValues: z.record(z.union([z.number(), z.string()])).optional(),
		}),
	),
	selectedAnswers: quizAnswersSchema,
	timedOut: z.boolean().optional(),
	startedAt: z.string().nullable().optional(),
	submittedAt: z.string().optional(),
	attemptsLeft: z.number().int().nonnegative().nullable().optional(),
	score: z.number().nullable().optional(),
});
export const readerStateSchema = z.object({
	supportsAttempts: z.boolean(),
	result: resultSchema.nullable(),
	attempt: quizAttemptSchema.nullable(),
	attemptsLeft: z.number().int().nonnegative().nullable(),
}) as z.ZodType<QuizReaderState>;
export const submitResponseSchema = z.union([
	resultSchema,
	z.object({
		alreadyAnswered: z.literal(true),
		readerState: readerStateSchema,
		passed: z.null(),
		questions: z.tuple([]),
	}),
]) as z.ZodType<QuizSubmitResponse>;

export const requestQuizAttempt = async <T>(
	url: Url,
	schema: z.ZodType<T>,
	signal: AbortSignal,
	body?: unknown,
): Promise<T> => {
	const fetcher = resolveModule("Fetcher");
	const requestBody = body === undefined ? undefined : JSON.stringify(body);
	let response: Awaited<ReturnType<typeof fetcher>>;
	try {
		response = await fetcher(
			url,
			requestBody,
			MimeTypes.json,
			body === undefined ? Method.GET : Method.POST,
			false,
			undefined,
			signal,
		);
	} catch (error) {
		if (signal.aborted) throw error;
		if (typeof error === "object" && error !== null && "type" in error && error.type === "Network")
			throw new QuizRequestError("offline", error as Error);
		throw error;
	}
	let data: unknown;
	try {
		data = await response.json();
	} catch (error) {
		if (error instanceof SyntaxError) throw new QuizRequestError("malformed", error);
		throw error;
	}
	if (!response.ok) {
		if (getQuizRequestErrorCode(data)) throw data;
		if (response.status === 401 || response.status === 403) throw new QuizRequestError("unauthorized");
		throw data;
	}
	const parsed = schema.safeParse(data);
	if (!parsed.success) throw new QuizRequestError("malformed");
	return parsed.data;
};
