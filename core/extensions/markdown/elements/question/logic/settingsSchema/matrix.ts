import t, { pluralize } from "@ext/localization/locale/translate";
import { z } from "zod";
import { defineSettings, message, setting } from "./define";
import { joinSummary, valueOf } from "./helpers";
import type { SettingsContext } from "./types";

const columnCount = (context: SettingsContext) => context.columns.length + (context.attrs.notApplicable ? 1 : 0);

export const matrixSchema = defineSettings({
	settings: {
		notApplicable: setting(z.boolean(), { group: "field", label: "editor.question.matrix.not-applicable" }),
		multiple: setting(z.boolean(), {
			group: "limits",
			label: "editor.question.matrix.choice",
			empty: "editor.question.matrix.single",
			options: [{ value: true, label: "editor.question.matrix.multiple" }],
		}),
		minPerRow: setting(
			z
				.number()
				.refine(
					(min) => Number.isInteger(min) && min >= 1,
					message("editor.question.settings.errors.positive-integer"),
				),
			{
				group: "limits",
				label: "editor.question.matrix.min-per-row",
				placeholder: () => "1",
				visible: (context) => !!context.attrs.multiple,
			},
		),
		maxPerRow: setting(z.number(), {
			group: "limits",
			label: "editor.question.matrix.max-per-row",
			placeholder: (context) => String(columnCount(context)),
			visible: (context) => !!context.attrs.multiple,
		}),
		shuffle: setting(z.boolean(), { group: "limits", label: "editor.question.matrix.shuffle" }),
		columns: setting(z.array(z.object({ id: z.string(), title: z.string() }))),
	},
	rules: (values, report, context) => {
		const min = valueOf(values, "minPerRow");
		const max = valueOf(values, "maxPerRow");
		const columns = columnCount(context);
		if (max !== undefined && (!Number.isInteger(max) || max > columns || (min !== undefined && max < min)))
			report("maxPerRow", t("editor.question.settings.errors.per-row", { max: String(columns) }));
	},
	summary: (context) =>
		joinSummary(
			pluralize(context.columns.length, {
				one: t("editor.question.settings.summary.value-one"),
				few: t("editor.question.settings.summary.value-few"),
				many: t("editor.question.settings.summary.value-many"),
			}),
			context.attrs.required && t("editor.question.settings.summary.every-row"),
			context.attrs.multiple && t("editor.question.settings.summary.multiple"),
			context.attrs.shuffle && t("editor.question.settings.summary.shuffled-rows"),
		),
});
