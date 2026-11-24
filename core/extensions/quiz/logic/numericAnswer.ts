import t from "@ext/localization/locale/translate";
import type { NumericSettings, QuestionType } from "@ext/markdown/elements/question/types";
import { z } from "zod";

const DEFAULTS: Partial<Record<QuestionType, Required<Pick<NumericSettings, "min" | "max" | "step">>>> = {
	slider: { min: 0, max: 10, step: 1 },
	scale: { min: 1, max: 5, step: 1 },
	rating: { min: 1, max: 5, step: 1 },
};

const SCALE_MAX = 10;
const SCALE_MIN_VALUES = 3;
const SCALE_STARTS: (number | undefined)[] = [0, 1];
const RATING_SIZE = { min: 3, max: 10 };

export type ScaleSizeIssue = "scale-max" | "scale-values";

export const getScaleSizeIssue = (min: number, max: number): ScaleSizeIssue | null => {
	if (max > SCALE_MAX) return "scale-max";
	if (max - min + 1 < SCALE_MIN_VALUES) return "scale-values";
	return null;
};

const isScaleStart = (min: number | undefined): min is number => SCALE_STARTS.includes(min);

export const isRatingSize = (max: number) => Number.isInteger(max) && max >= RATING_SIZE.min && max <= RATING_SIZE.max;

const NUMBER_PATTERN = /^-?\d+(?:[.,]\d+)?$/;
const EPSILON = 1e-9;

export const resolveNumericSettings = (type: QuestionType, settings: NumericSettings): NumericSettings => {
	const defaults = DEFAULTS[type];
	if (!defaults) return { ...settings, step: undefined };
	if (type === "rating") {
		const step = settings.step === 0.5 ? 0.5 : 1;
		const max = settings.max != null && isRatingSize(settings.max) ? settings.max : defaults.max;
		return { ...settings, min: step, max, step };
	}
	if (type === "scale") {
		const min = isScaleStart(settings.min) ? settings.min : defaults.min;
		const max = settings.max ?? defaults.max;
		return { ...settings, min, max: getScaleSizeIssue(min, max) ? defaults.max : max, step: defaults.step };
	}
	return {
		...settings,
		min: settings.min ?? defaults.min,
		max: settings.max ?? defaults.max,
		step: settings.step ?? defaults.step,
	};
};

export const parseNumberInput = (text: string): number | null => {
	const trimmed = text.trim();
	return NUMBER_PATTERN.test(trimmed) ? Number(trimmed.replace(",", ".")) : null;
};

const isOnStep = (value: number, step: number, base: number) => {
	const ratio = (value - base) / step;
	return Math.abs(ratio - Math.round(ratio)) < EPSILON;
};

export const numericValueSchema = ({ min, max, step }: NumericSettings) => {
	const outOf = (kind: "min" | "max" | "step", limit: number) =>
		t(`quiz.number.errors.${kind}`, { limit: formatNumericValue(limit) });
	let schema = z
		.number({ invalid_type_error: t("quiz.number.errors.not-a-number") })
		.finite(t("quiz.number.errors.not-a-number"));
	if (min != null) schema = schema.min(min, outOf("min", min));
	if (max != null) schema = schema.max(max, outOf("max", max));
	return step ? schema.refine((value) => isOnStep(value, step, min ?? 0), outOf("step", step)) : schema;
};

export const formatNumericValue = (value: number, unit?: string): string => {
	const number = value.toLocaleString(undefined, { maximumFractionDigits: 10 });
	return unit ? `${number} ${unit}` : number;
};
