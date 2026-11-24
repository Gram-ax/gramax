import t, { pluralize } from "@ext/localization/locale/translate";
import { isRatingSize, resolveNumericSettings } from "@ext/quiz/logic/numericAnswer";
import { z } from "zod";
import { DEFAULT_RATING_ICON, getRatingIcon, RATING_ICONS } from "../ratingIcons";
import { defineSettings, message, setting } from "./define";
import { fitsNumeric, joinSummary, num, requiredPart, str, valueOf } from "./helpers";

const iconNoun = (icon: string | undefined, count: number) =>
	getRatingIcon(icon) === DEFAULT_RATING_ICON
		? pluralize(count, {
				one: t("editor.question.rating.icons.star-one"),
				few: t("editor.question.rating.icons.star-few"),
				many: t("editor.question.rating.icons.star-many"),
			})
		: pluralize(count, {
				one: t("editor.question.rating.icons.other-one"),
				few: t("editor.question.rating.icons.other-few"),
				many: t("editor.question.rating.icons.other-many"),
			});

export const ratingSchema = defineSettings({
	settings: {
		icon: setting(z.string(), {
			group: "field",
			label: "editor.question.rating.icon",
			empty: DEFAULT_RATING_ICON.label,
			emptyIcon: DEFAULT_RATING_ICON.code,
			options: RATING_ICONS.slice(1).map(({ code, label }) => ({ value: code, label, icon: code })),
		}),
		max: setting(z.number().refine(isRatingSize, message("editor.question.settings.errors.rating-size")), {
			group: "limits",
			label: "editor.question.rating.count",
			placeholder: () => "5",
		}),
		step: setting(z.literal(0.5), {
			group: "limits",
			label: "editor.question.numeric.step",
			empty: "editor.question.rating.whole-step",
			options: [{ value: 0.5, label: "editor.question.rating.half-step" }],
		}),
		correctMax: setting(z.number(), {
			group: "correct",
			label: "editor.question.rating.correct-to",
			hint: "editor.question.rating.correct-hint",
			placeholder: () => t("editor.question.settings.placeholders.exact-only"),
			visible: (context) => context.attrs.correctValue != null,
		}),
		minLabel: setting(z.string()),
		maxLabel: setting(z.string()),
		correctValue: setting(z.number()),
	},
	rules: (values, report) => {
		const from = valueOf(values, "correctValue");
		const to = valueOf(values, "correctMax");
		if (from !== undefined && !fitsNumeric("rating", values, from))
			report("correctValue", t("editor.question.numeric.correct-out-of-range"));
		if (to !== undefined && (!fitsNumeric("rating", values, to) || (from !== undefined && to < from)))
			report("correctMax", t("editor.question.settings.errors.range-order"));
	},
	summary: (context) => {
		const settings = resolveNumericSettings("rating", { max: num(context, "max"), step: num(context, "step") });
		return joinSummary(
			iconNoun(str(context, "icon"), settings.max),
			t(
				settings.step === 0.5
					? "editor.question.settings.summary.half-step"
					: "editor.question.settings.summary.whole-step",
			),
			requiredPart(context),
		);
	},
});
