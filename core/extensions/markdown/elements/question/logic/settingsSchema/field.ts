import t from "@ext/localization/locale/translate";
import { z } from "zod";
import { defineSettings, message, setting } from "./define";
import { valueOf } from "./helpers";
import type { SettingsContext } from "./types";

const num = (context: SettingsContext, key: string) =>
	typeof context.attrs[key] === "number" ? (context.attrs[key] as number) : undefined;

const isValidPattern = (pattern: string) => {
	try {
		new RegExp(pattern);
		return true;
	} catch {
		return false;
	}
};

export const FIELD_SETTINGS_SCHEMA = defineSettings({
	settings: {
		width: setting(z.enum(["1/2", "1/3", "1/4"]), {
			group: "field",
			label: "editor.question.field.width.title",
			empty: "editor.question.field.width.full",
			options: [
				{ value: "1/2", label: "editor.question.field.width.1/2" },
				{ value: "1/3", label: "editor.question.field.width.1/3" },
				{ value: "1/4", label: "editor.question.field.width.1/4" },
			],
		}),
		placeholder: setting(z.string(), {
			group: "field",
			label: "editor.question.settings.placeholder",
			placeholder: () => t("quiz.answer-placeholder.render"),
		}),
		required: setting(z.boolean(), {
			group: "limits",
			label: "editor.question.field.required",
			visible: (context) => !!context.attrs.questionRequired,
		}),
		format: setting(z.enum(["email", "phone", "url"]), {
			group: "limits",
			label: "editor.question.field.format.title",
			empty: "editor.question.field.format.any",
			options: [
				{ value: "email", label: "editor.question.field.format.email" },
				{ value: "phone", label: "editor.question.field.format.phone" },
				{ value: "url", label: "editor.question.field.format.url" },
			],
		}),
		pattern: setting(z.string().refine(isValidPattern, message("editor.question.settings.errors.pattern")), {
			group: "limits",
			label: "editor.question.field.pattern",
			hint: "editor.question.field.pattern-hint",
			placeholder: () => "\\d{6}",
		}),
		minLength: setting(
			z
				.number()
				.refine(
					(min) => Number.isInteger(min) && min >= 0,
					message("editor.question.settings.errors.positive-integer"),
				),
			{ group: "limits", label: "editor.question.field.min-length", placeholder: () => "0" },
		),
		maxLength: setting(z.number(), {
			group: "limits",
			label: "editor.question.field.max-length",
			placeholder: () => t("editor.question.settings.placeholders.no-limit"),
		}),
		label: setting(z.string()),
	},
	rules: (values, report) => {
		const min = valueOf(values, "minLength");
		const max = valueOf(values, "maxLength");
		if (max !== undefined && (!Number.isInteger(max) || max < 1 || (min !== undefined && max < min)))
			report("maxLength", t("editor.question.settings.errors.max-above-min"));
	},
	summary: (context) => {
		const parts: string[] = [];
		if (context.attrs.width) parts.push(String(context.attrs.width));
		if (context.attrs.format) parts.push(t(`editor.question.field.format.${context.attrs.format as "email"}`));
		if (context.attrs.pattern) parts.push(t("editor.question.field.pattern-short"));
		const max = num(context, "maxLength");
		if (max !== undefined) parts.push(t("editor.question.settings.summary.max-length", { value: String(max) }));
		return parts.join(" · ");
	},
});
