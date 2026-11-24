import t from "@ext/localization/locale/translate";
import { z } from "zod";
import { defineSettings, setting } from "./define";
import {
	correctValueRule,
	correctValueSettings,
	formatRange,
	joinSummary,
	num,
	placeholder,
	rangeRule,
	rangeSettings,
	requiredPart,
	str,
	unitSetting,
} from "./helpers";

export const numberSchema = defineSettings({
	settings: {
		placeholder: setting(z.string(), {
			group: "field",
			label: "editor.question.settings.placeholder",
			placeholder: placeholder("quiz.number.placeholder"),
		}),
		unit: unitSetting,
		...rangeSettings,
		...correctValueSettings,
	},
	rules: (values, report) => {
		rangeRule(values, report);
		correctValueRule("number")(values, report);
	},
	summary: (context) =>
		joinSummary(
			formatRange(num(context, "min"), num(context, "max"), str(context, "unit")) ??
				t("editor.question.settings.summary.any-number"),
			requiredPart(context),
		),
});
