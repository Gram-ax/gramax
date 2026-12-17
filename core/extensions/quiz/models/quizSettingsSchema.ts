import validateEmail from "@core/utils/validateEmail";
import t from "@ext/localization/locale/translate";
import type { QuizRecipients, QuizSettings } from "@ext/quiz/models/types";
import { z } from "zod";

const withoutEmpty = <T extends object>(value: T | null | undefined): T | undefined => {
	if (!value) return undefined;
	const entries = Object.entries(value).filter(([, field]) => field !== undefined);
	return entries.length ? (Object.fromEntries(entries) as T) : undefined;
};

const flag = z
	.boolean()
	.nullish()
	.transform((value) => (value === true ? true : undefined));

const nonEmptyList = (list: string[] | undefined) => (list?.length ? list : undefined);

const recipientsSchema = z
	.object({
		groups: z.array(z.string()).optional().transform(nonEmptyList),
		users: z.array(z.string()).optional().transform(nonEmptyList),
		emails: z
			.array(z.string())
			.optional()
			.superRefine((emails, ctx) => {
				const invalid = (emails ?? []).filter((email) => !validateEmail(email));
				if (invalid.length)
					ctx.addIssue({
						code: z.ZodIssueCode.custom,
						message: t("quiz.settings.recipients.emails.invalid", { emails: invalid.join(", ") }),
					});
			})
			.transform(nonEmptyList),
		userQuestionId: z
			.string()
			.nullish()
			.transform((id) => id || undefined),
	})
	.nullish()
	.transform((recipients): QuizRecipients | undefined => withoutEmpty(recipients));

const optionalInt = (min: number, messageKey: Parameters<typeof t>[0]) =>
	z.preprocess(
		(value) => (value === "" || value === null || value === undefined ? undefined : value),
		z
			.number({ errorMap: () => ({ message: t(messageKey) }) })
			.int()
			.min(min)
			.optional(),
	);

export const quizSettingsSchema = z
	.object({
		mode: z.enum(["test", "survey"]).nullish(),
		showAnswers: flag,
		canRetake: flag,
		shuffleQuestions: flag,
		timeLimit: optionalInt(1, "quiz.settings.time-limit.invalid"),
		maxAttempts: optionalInt(2, "quiz.settings.max-attempts.invalid"),
		countOfCorrectAnswers: z
			.number()
			.nullish()
			.transform((count) => (typeof count === "number" ? count : undefined)),
		recipients: recipientsSchema,
	})
	.nullish()
	.transform((quiz): QuizSettings | undefined => {
		if (!quiz) return undefined;
		const survey = quiz.mode === "survey";
		return withoutEmpty<QuizSettings>({
			mode: survey ? "survey" : undefined,
			showAnswers: survey ? undefined : quiz.showAnswers,
			canRetake: quiz.canRetake,
			timeLimit: survey ? undefined : quiz.timeLimit,
			maxAttempts: quiz.canRetake ? quiz.maxAttempts : undefined,
			shuffleQuestions: quiz.shuffleQuestions,
			countOfCorrectAnswers: survey ? undefined : quiz.countOfCorrectAnswers,
			recipients: quiz.recipients,
		});
	});
