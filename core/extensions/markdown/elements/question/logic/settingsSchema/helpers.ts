import t, { type TranslationKey } from "@ext/localization/locale/translate";
import type { QuestionType } from "@ext/markdown/elements/question/types";
import { numericValueSchema, resolveNumericSettings } from "@ext/quiz/logic/numericAnswer";
import { z } from "zod";
import { message, setting } from "./define";
import type { SettingsContext } from "./types";

export const num = (context: SettingsContext, key: string): number | undefined => {
	const value = context.attrs[key];
	return typeof value === "number" ? value : undefined;
};

export const str = (context: SettingsContext, key: string): string | undefined => {
	const value = context.attrs[key];
	return typeof value === "string" && value ? value : undefined;
};

export const isNps = (context: SettingsContext) => context.attrs.preset === "nps";

export const placeholder = (key: TranslationKey) => () => t(key);

export const rangeSettings = {
	min: setting(z.number(), {
		group: "limits",
		label: "editor.question.numeric.min",
		placeholder: placeholder("editor.question.settings.placeholders.no-limit"),
	}),
	max: setting(z.number(), {
		group: "limits",
		label: "editor.question.numeric.max",
		placeholder: placeholder("editor.question.settings.placeholders.no-limit"),
	}),
};

export const stepSetting = (defaults: { step: number }) =>
	setting(
		z.number().refine((step) => step > 0, message("editor.question.settings.errors.step-positive")),
		{
			group: "limits",
			label: "editor.question.numeric.step",
			placeholder: () => String(defaults.step),
		},
	);

export const toleranceSetting = setting(
	z.number().refine((tolerance) => tolerance >= 0, message("editor.question.settings.errors.tolerance-negative")),
	{ group: "correct", label: "editor.question.numeric.tolerance", placeholder: () => "0" },
);

export const unitSetting = setting(z.string(), {
	group: "field",
	label: "editor.question.numeric.unit",
	placeholder: placeholder("editor.question.settings.placeholders.unit"),
});

export const correctValueSettings = {
	correctValue: setting(z.number(), {
		group: "correct",
		label: "editor.question.numeric.correct",
		placeholder: placeholder("editor.question.settings.placeholders.not-set"),
	}),
	tolerance: toleranceSetting,
};

export const formatRange = (min?: number, max?: number, unit?: string) => {
	const suffix = unit ? ` ${unit}` : "";
	if (min !== undefined && max !== undefined) return `${min}–${max}${suffix}`;
	if (min !== undefined) return t("editor.question.settings.summary.from", { value: `${min}${suffix}` });
	if (max !== undefined) return t("editor.question.settings.summary.to", { value: `${max}${suffix}` });
	return null;
};

export const joinSummary = (...parts: (string | null | false | undefined)[]) => parts.filter(Boolean).join(" · ");

export const requiredPart = (context: SettingsContext) =>
	context.attrs.required ? t("editor.question.settings.summary.required") : null;

export const valueOf = (values: Record<string, unknown>, key: string) =>
	typeof values[key] === "number" ? (values[key] as number) : undefined;

export const fitsNumeric = (type: QuestionType, values: Record<string, unknown>, value: number) =>
	numericValueSchema(
		resolveNumericSettings(type, {
			min: valueOf(values, "min"),
			max: valueOf(values, "max"),
			step: valueOf(values, "step"),
		}),
	).safeParse(value).success;

export const rangeRule = (values: Record<string, unknown>, report: (key: string, text: string) => void) => {
	const min = valueOf(values, "min");
	const max = valueOf(values, "max");
	if (min !== undefined && max !== undefined && max <= min)
		report("max", t("editor.question.settings.errors.max-above-min"));
};

export const correctValueRule =
	(type: QuestionType) => (values: Record<string, unknown>, report: (key: string, text: string) => void) => {
		const correct = valueOf(values, "correctValue");
		if (correct !== undefined && !fitsNumeric(type, values, correct))
			report("correctValue", t("editor.question.numeric.correct-out-of-range"));
	};
