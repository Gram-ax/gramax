import t, { type TranslationKey } from "@ext/localization/locale/translate";
import { z } from "zod";
import type {
	QuestionTypeSchema,
	SettingErrors,
	SettingField,
	SettingOption,
	SettingsContext,
	SettingsGroup,
} from "./types";

interface FieldMeta {
	group: SettingsGroup;
	label: TranslationKey;
	hint?: TranslationKey;
	visible?: (context: SettingsContext) => boolean;
	placeholder?: (context: SettingsContext) => string;
	options?: SettingOption[];
	empty?: TranslationKey;
	emptyIcon?: string;
}

/** A setting without `meta` is edited inline in the block, so the popover does not show it. */
export interface Setting {
	type: z.ZodTypeAny;
	meta?: FieldMeta;
}

export const setting = (type: z.ZodTypeAny, meta?: FieldMeta): Setting => ({ type, meta });

/** Messages are built at validation time: the interface language may change after the module loads. */
export const message = (key: TranslationKey, values?: Record<string, string>) => () => ({ message: t(key, values) });

type Report = (key: string, message: string) => void;

interface SettingsDefinition {
	settings: Record<string, Setting>;
	rules?: (values: Record<string, unknown>, report: Report, context: SettingsContext) => void;
	summary: (context: SettingsContext) => string;
}

const unwrap = (type: z.ZodTypeAny): z.ZodTypeAny => (type instanceof z.ZodEffects ? unwrap(type.innerType()) : type);

const kindOf = (type: z.ZodTypeAny, meta: FieldMeta): SettingField["kind"] => {
	if (meta.options) return "select";
	const base = unwrap(type);
	if (base instanceof z.ZodNumber) return "number";
	if (base instanceof z.ZodBoolean) return "toggle";
	return "text";
};

const toField = (key: string, { type, meta }: Setting) =>
	({ ...meta, key, kind: kindOf(type, meta), placeholder: meta.placeholder ?? (() => "") }) as SettingField;

const toErrors = (error: z.ZodError): SettingErrors => {
	const errors: SettingErrors = {};
	for (const issue of error.issues) errors[String(issue.path[0])] ??= issue.message;
	return errors;
};

export const defineSettings = ({ settings, rules, summary }: SettingsDefinition): QuestionTypeSchema => {
	const entries = Object.entries(settings);
	const shape = z.object(Object.fromEntries(entries.map(([key, { type }]) => [key, type.nullish()])));

	return {
		fields: entries.filter(([, entry]) => entry.meta).map(([key, entry]) => toField(key, entry)),
		inlineKeys: entries.filter(([, entry]) => !entry.meta).map(([key]) => key),
		summary,
		validate: (context) => {
			const withRules = shape.superRefine((values, ctx) => {
				const report: Report = (key, text) =>
					ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: text });
				rules?.(values, report, context);
			});
			const result = withRules.safeParse(context.attrs);
			return result.success ? {} : toErrors(result.error);
		},
	};
};
