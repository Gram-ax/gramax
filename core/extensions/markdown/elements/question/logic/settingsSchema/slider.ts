import t from "@ext/localization/locale/translate";
import { resolveNumericSettings } from "@ext/quiz/logic/numericAnswer";
import { z } from "zod";
import { defineSettings, setting } from "./define";
import {
	correctValueRule,
	fitsNumeric,
	formatRange,
	joinSummary,
	num,
	rangeRule,
	requiredPart,
	stepSetting,
	str,
	toleranceSetting,
	unitSetting,
	valueOf,
} from "./helpers";

const SLIDER_RANGE = resolveNumericSettings("slider", {}) as { min: number; max: number; step: number };

export const sliderSchema = defineSettings({
	settings: {
		unit: unitSetting,
		initial: setting(z.number(), {
			group: "field",
			label: "editor.question.settings.initial",
			placeholder: () => t("quiz.slider.not-selected"),
		}),
		step: stepSetting(SLIDER_RANGE),
		tolerance: toleranceSetting,
		min: setting(z.number()),
		max: setting(z.number()),
		correctValue: setting(z.number()),
	},
	rules: (values, report) => {
		rangeRule(values, report);
		correctValueRule("slider")(values, report);
		const initial = valueOf(values, "initial");
		if (initial !== undefined && !fitsNumeric("slider", values, initial))
			report("initial", t("editor.question.settings.errors.out-of-range"));
	},
	summary: (context) => {
		const settings = resolveNumericSettings("slider", {
			min: num(context, "min"),
			max: num(context, "max"),
			step: num(context, "step"),
		});
		return joinSummary(
			formatRange(settings.min, settings.max, str(context, "unit")),
			t("editor.question.settings.summary.step", { value: String(settings.step) }),
			num(context, "initial") !== undefined &&
				t("editor.question.settings.summary.initial", { value: String(num(context, "initial")) }),
			requiredPart(context),
		);
	},
});
