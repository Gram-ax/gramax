import t from "@ext/localization/locale/translate";
import { getScaleSizeIssue, resolveNumericSettings } from "@ext/quiz/logic/numericAnswer";
import { z } from "zod";
import { defineSettings, setting } from "./define";
import { isNps, joinSummary, num, str, valueOf } from "./helpers";

export const scaleSchema = defineSettings({
	settings: {
		preset: setting(z.literal("nps"), {
			group: "field",
			label: "editor.question.scale.preset",
			empty: "editor.question.scale.no-preset",
			options: [{ value: "nps", label: "editor.question.scale.nps" }],
		}),
		min: setting(z.union([z.literal(0), z.literal(1)]), {
			group: "limits",
			label: "editor.question.numeric.min",
			options: [
				{ value: 0, label: "editor.question.scale.from-zero" },
				{ value: 1, label: "editor.question.scale.from-one" },
			],
			visible: (context) => !isNps(context),
		}),
		max: setting(z.number(), {
			group: "limits",
			label: "editor.question.numeric.max",
			placeholder: () => "5",
			visible: (context) => !isNps(context),
		}),
		minLabel: setting(z.string()),
		maxLabel: setting(z.string()),
		correctValue: setting(z.number()),
	},
	rules: (values, report) => {
		const { min, max } = resolveNumericSettings("scale", {
			min: valueOf(values, "min"),
			max: valueOf(values, "max"),
		}) as { min: number; max: number };
		const sizeIssue = getScaleSizeIssue(min, valueOf(values, "max") ?? max);
		if (sizeIssue) report("max", t(`editor.question.settings.errors.${sizeIssue}`));
		const correct = valueOf(values, "correctValue");
		if (correct !== undefined && (correct < min || correct > max))
			report("correctValue", t("editor.question.numeric.correct-out-of-range"));
	},
	summary: (context) => {
		const settings = resolveNumericSettings("scale", { min: num(context, "min"), max: num(context, "max") });
		const labels =
			str(context, "minLabel") && str(context, "maxLabel")
				? t("editor.question.settings.summary.labels", {
						min: str(context, "minLabel"),
						max: str(context, "maxLabel"),
					})
				: null;
		return joinSummary(`${settings.min}–${settings.max}`, labels);
	},
});
