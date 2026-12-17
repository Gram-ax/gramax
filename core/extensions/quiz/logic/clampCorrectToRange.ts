import type { NumericCorrect, NumericSettings, QuestionType } from "@ext/markdown/elements/question/types";
import { numericValueSchema, resolveNumericSettings } from "@ext/quiz/logic/numericAnswer";

type CorrectKey = keyof NumericCorrect | "correctMax";
type CorrectPatch = Partial<Record<CorrectKey, number | null>>;

const RANGE_KEYS = ["min", "max", "step"] as const;
const CORRECT_KEYS: CorrectKey[] = ["correctValue", "correctMax"];
const PRECISION = 1e10;

const snap = (value: number, { min, max, step }: NumericSettings): number => {
	const bounded = Math.min(Math.max(value, min ?? Number.NEGATIVE_INFINITY), max ?? Number.POSITIVE_INFINITY);
	if (!step) return bounded;
	const base = min ?? 0;
	const onStep = Math.round((Math.round((bounded - base) / step) * step + base) * PRECISION) / PRECISION;
	return max !== undefined && onStep > max ? onStep - step : onStep;
};

export const clampCorrectToRange = (
	type: QuestionType,
	attrs: Record<string, unknown>,
	patch: Record<string, unknown>,
): CorrectPatch => {
	if (!RANGE_KEYS.some((key) => key in patch)) return {};
	const pick = (key: (typeof RANGE_KEYS)[number]) => {
		const value = key in patch ? patch[key] : attrs[key];
		return typeof value === "number" ? value : undefined;
	};
	const settings = resolveNumericSettings(type, { min: pick("min"), max: pick("max"), step: pick("step") });
	const isValidRange = settings.min === undefined || settings.max === undefined || settings.min < settings.max;
	const schema = numericValueSchema(settings);

	const result: CorrectPatch = {};
	for (const key of CORRECT_KEYS) {
		if (key in patch) continue;
		const value = attrs[key];
		if (typeof value !== "number" || schema.safeParse(value).success) continue;
		const snapped = isValidRange ? snap(value, settings) : null;
		result[key] = snapped !== null && schema.safeParse(snapped).success ? snapped : null;
	}
	return result;
};
