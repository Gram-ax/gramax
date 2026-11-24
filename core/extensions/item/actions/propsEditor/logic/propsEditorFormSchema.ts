import t from "@ext/localization/locale/translate";
import { quizSettingsSchema } from "@ext/quiz/models/quizSettingsSchema";
import type { RefObject } from "react";
import { z } from "zod";

// the message must land on the `aliases` field itself: an error on an array element (aliases.0)
// has no FormMessage to render it, and the invisible error would block the save silently
const aliasError = (alias: string, takenAliases: RefObject<string[]>, ownAliases: RefObject<Set<string>>) => {
	if (!alias) return t("must-be-not-empty");
	if (!alias.split("/").every((segment) => /^[\w\d\-_]+$/m.test(segment)))
		return t("no-encoding-symbols-in-url-no-dot");
	// the paths the article already carries are its own, not somebody else's claim
	if (!ownAliases.current?.has(alias) && takenAliases.current?.includes(alias)) return t("alias-taken");
	return null;
};

export const createPropsEditorFormSchema = (
	brotherFileNames: RefObject<string[]>,
	takenAliases: RefObject<string[]>,
	ownAliases: RefObject<Set<string>>,
) => {
	return z.object({
		title: z.string().min(1, { message: t("must-be-not-empty") }),
		description: z.string().optional().default(""),
		fileName: z
			.string()
			.min(1, { message: t("must-be-not-empty") })
			.refine((val) => /^[\w\d\-_]+$/m.test(val), {
				message: t("no-encoding-symbols-in-url-no-dot"),
			})
			.refine((val) => !brotherFileNames.current?.includes(val.toLowerCase()), {
				message: t("cant-be-same-name"),
			}),
		expanded: z.boolean().optional().default(true),
		quiz: quizSettingsSchema,
		searchPhrases: z.array(z.string().min(1, { message: t("must-be-not-empty") })).nullish(),
		aliases: z
			.array(z.string())
			.nullish()
			.superRefine((aliases, ctx) => {
				for (const alias of aliases ?? []) {
					const message = aliasError(alias, takenAliases, ownAliases);
					if (message)
						ctx.addIssue({
							code: z.ZodIssueCode.custom,
							message: `${alias} — ${message}`,
						});
				}
			}),
	});
};

export type PropsEditorFormValues = z.infer<ReturnType<typeof createPropsEditorFormSchema>>;
