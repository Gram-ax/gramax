import type { CheckAnswer } from "@ext/markdown/elements/answer/types";
import type {
	QuizAttemptState,
	QuizLatestResponse,
	QuizSavedAnswer,
	QuizSubmissionResult,
} from "@ext/quiz/models/types";
import { z } from "zod";

const id = z.number().int().positive().safe();
const attemptsLeft = z.number().int().nonnegative().nullable();
// Zod infers optional object fields with this project's strictNullChecks:false; runtime schemas require them.
export const quizAnswersSchema = z.array(
	z.object({ questionId: z.string(), answersIds: z.record(z.unknown()) }),
) as z.ZodType<CheckAnswer[]>;
export const quizAttemptSchema = z.object({
	attemptId: id,
	remainingSeconds: z.number().int().nonnegative(),
	timeLimitSeconds: z.number().int().positive(),
	draft: quizAnswersSchema,
	attemptsLeft,
}) as z.ZodType<QuizAttemptState>;
export const quizSavedAnswerSchema = z.object({
	id,
	answers: quizAnswersSchema,
	score: z.number().nullable(),
	successful: z.boolean().nullable(),
	startedAt: z.string().datetime({ offset: true }).nullable(),
	submittedAt: z.string().datetime({ offset: true }),
	timedOut: z.boolean(),
}) as z.ZodType<QuizSavedAnswer>;
export const quizLatestSchema = z.object({
	data: quizAnswersSchema.nullable(),
	result: quizSavedAnswerSchema.nullable(),
	attempt: quizAttemptSchema.nullable(),
	attemptsLeft,
}) as z.ZodType<QuizLatestResponse>;
export const quizSubmissionSchema = z.object({
	result: quizSavedAnswerSchema,
	attemptsLeft,
}) as z.ZodType<QuizSubmissionResult>;
