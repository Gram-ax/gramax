import type { ExportLevel } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/sharePopoverPreferences";
import type { ExportParams } from "@ext/export/ExportParams";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

const schema = z.object({
	titlePage: z.boolean(),
	tocPage: z.boolean(),
	titleNumber: z.boolean(),
	articleTitle: z.boolean(),
	hideChildLinks: z.boolean(),
	template: z.string().optional(),
});

export type ExportFormValues = z.infer<typeof schema>;

const defaults: ExportFormValues = {
	titlePage: false,
	tocPage: false,
	titleNumber: false,
	articleTitle: true,
	hideChildLinks: false,
};

// Storage can throw (blocked in a private window) or hold a broken value: the popover then starts from the defaults.
const readSaved = (storageKey: string): ExportFormValues => {
	try {
		const saved = localStorage.getItem(storageKey);
		return saved ? { ...defaults, ...JSON.parse(saved) } : defaults;
	} catch {
		return defaults;
	}
};

const save = (storageKey: string, values: ExportFormValues) => {
	try {
		localStorage.setItem(storageKey, JSON.stringify(values));
	} catch {}
};

/** The export form, remembered per format between openings. */
export const useExportForm = (storageKey: string, scope: ExportLevel, templates: string[]) => {
	const [defaultValues] = useState(() => {
		const saved = readSaved(storageKey);
		return { ...saved, template: templates.includes(saved.template) ? saved.template : undefined };
	});
	const [useTemplate, setUseTemplate] = useState(Boolean(defaultValues.template));

	const form = useForm<ExportFormValues>({
		resolver: zodResolver(schema),
		defaultValues,
		mode: "onChange",
	});

	const onUseTemplateChange = (checked: boolean) => {
		setUseTemplate(checked);
		if (!checked) form.setValue("template", undefined);
	};

	/** Saves the values for the next opening and returns what the export takes for this scope. */
	const toExportParams = (values: ExportFormValues): ExportParams => {
		const template = useTemplate && templates.includes(values.template) ? values.template : undefined;
		save(storageKey, { ...values, template });

		const { titlePage, tocPage, titleNumber, articleTitle, hideChildLinks } = values;
		return scope === "article"
			? { titlePage: false, tocPage: false, titleNumber: false, articleTitle, hideChildLinks, template }
			: { titlePage, tocPage, titleNumber, articleTitle: true, hideChildLinks, template };
	};

	return { form, useTemplate, onUseTemplateChange, toExportParams };
};
