import t from "@ext/localization/locale/translate";
import { z } from "zod";
import { defineSettings, setting } from "./define";

export const optionsSchema = defineSettings({
	settings: {
		shuffle: setting(z.boolean(), { group: "limits", label: "editor.question.options.shuffle" }),
	},
	summary: (context) => (context.attrs.shuffle ? t("editor.question.settings.summary.shuffled") : ""),
});
