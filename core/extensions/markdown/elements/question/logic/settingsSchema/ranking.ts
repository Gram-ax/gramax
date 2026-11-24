import t from "@ext/localization/locale/translate";
import { z } from "zod";
import { defineSettings, setting } from "./define";
import { joinSummary, num, valueOf } from "./helpers";

const isCount = (value: number, max: number) => Number.isInteger(value) && value >= 1 && value <= max;

export const rankingSchema = defineSettings({
	settings: {
		rankCount: setting(z.number(), {
			group: "limits",
			label: "editor.question.ranking.count",
			placeholder: () => t("editor.question.ranking.all"),
		}),
		shuffle: setting(z.boolean(), { group: "limits", label: "editor.question.ranking.shuffle" }),
		correctOrder: setting(z.boolean(), {
			group: "correct",
			label: "editor.question.ranking.correct-order",
			hint: "editor.question.ranking.correct-order-hint",
		}),
	},
	rules: (values, report, context) => {
		const total = context.answers.length;
		const count = valueOf(values, "rankCount");
		if (count !== undefined && !isCount(count, total))
			report("rankCount", t("editor.question.settings.errors.rank-count", { total: String(total) }));
	},
	summary: (context) =>
		joinSummary(
			num(context, "rankCount") === undefined
				? t("editor.question.settings.summary.rank-all", { count: String(context.answers.length) })
				: t("editor.question.settings.summary.rank-some", {
						count: String(num(context, "rankCount")),
						total: String(context.answers.length),
					}),
			context.attrs.shuffle && t("editor.question.settings.summary.shuffled"),
		),
});
