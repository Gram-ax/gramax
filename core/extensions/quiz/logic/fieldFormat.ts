import t from "@ext/localization/locale/translate";
import type { FieldFormat } from "@ext/markdown/elements/answer/types";
import { z } from "zod";

const PHONE_CHARS = /^\+?[\d\s()-]+$/;

const hasPhoneDigits = (value: string) => {
	const digits = value.replace(/\D/g, "").length;
	return digits >= 10 && digits <= 15;
};

const isHttpUrl = (value: string) => {
	try {
		return /^https?:$/.test(new URL(value).protocol);
	} catch {
		return false;
	}
};

const fullMatch = (pattern: string) => {
	try {
		return new RegExp(`^(?:${pattern})$`, "u");
	} catch {
		return null;
	}
};

export const FIELD_INPUT_MODE: Record<FieldFormat, "text" | "email" | "tel" | "url"> = {
	any: "text",
	email: "email",
	phone: "tel",
	url: "url",
};

const FORMAT_EXAMPLES: Partial<Record<FieldFormat, string>> = {
	email: "name@example.com",
	phone: "+7 900 123-45-67",
	url: "https://example.com",
};

export const getFieldPlaceholder = (field: { placeholder?: string | null; format?: FieldFormat | null }) =>
	field.placeholder || FORMAT_EXAMPLES[field.format ?? "any"] || t("quiz.answer-placeholder.render");

export interface TextFieldRules {
	format?: FieldFormat;
	pattern?: string;
	minLength?: number;
	maxLength?: number;
}

type FieldErrorKind = Exclude<FieldFormat, "any"> | "pattern" | "min-length" | "max-length";

const fieldError = (kind: FieldErrorKind, limit?: number) =>
	t(`quiz.field.errors.${kind}`, limit == null ? undefined : { value: String(limit) });

/** An empty value passes: whether a field may stay empty is the required check, not this one. */
export const textFieldSchema = ({ format, pattern, minLength, maxLength }: TextFieldRules) => {
	let schema = z.string().trim();
	if (format === "email") schema = schema.email(fieldError("email"));
	if (format === "phone") schema = schema.regex(PHONE_CHARS, fieldError("phone"));
	if (format === "url") schema = schema.url(fieldError("url"));
	const patternRegExp = pattern ? fullMatch(pattern) : null;
	if (patternRegExp) schema = schema.regex(patternRegExp, fieldError("pattern"));
	if (minLength != null) schema = schema.min(minLength, fieldError("min-length", minLength));
	if (maxLength != null) schema = schema.max(maxLength, fieldError("max-length", maxLength));
	const checked = schema
		.refine((value) => format !== "phone" || hasPhoneDigits(value), fieldError("phone"))
		.refine((value) => format !== "url" || isHttpUrl(value), fieldError("url"));
	return z.preprocess(
		(value) => (typeof value === "string" && !value.trim() ? undefined : value),
		checked.optional(),
	);
};

export const getValidationError = (schema: z.ZodTypeAny, value: unknown): string | null => {
	const result = schema.safeParse(value);
	return result.success ? null : result.error.issues[0].message;
};
