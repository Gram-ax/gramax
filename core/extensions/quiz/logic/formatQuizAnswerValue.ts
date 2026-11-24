import AuthorInfoCodec from "@core-ui/utils/authorInfoCodec";
import t from "@ext/localization/locale/translate";
import type { AnswerType, QuizUser } from "@ext/markdown/elements/answer/types";
import { formatIsoDate, isIsoDate, isIsoDateRange } from "./isoDate";
import { formatNumericValue, resolveNumericSettings } from "./numericAnswer";

interface FormatSettings {
	unit?: string;
	max?: number;
}

type TitledAnswer = { id: string; title?: string; label?: string };

const formatDate = (value: unknown): string | null => {
	if (isIsoDate(value)) return formatIsoDate(value);
	if (!isIsoDateRange(value)) return null;
	const [from, to] = value.split("/");
	return `${formatIsoDate(from)} — ${formatIsoDate(to)}`;
};

export const formatQuizAnswerValue = (
	type: AnswerType,
	value: unknown,
	settings: FormatSettings = {},
): string | null => {
	switch (type) {
		case "date":
			return formatDate(value);
		case "user":
			return Array.isArray(value) ? (value as QuizUser[]).map(AuthorInfoCodec.serialize).join(", ") : null;
		case "text":
			return typeof value === "string" ? value : null;
		case "number":
		case "slider":
		case "scale":
			return typeof value === "number" ? formatNumericValue(value, settings.unit) : null;
		case "rating":
			return typeof value === "number"
				? t("quiz.rating.value", {
						value: String(value),
						max: String(resolveNumericSettings("rating", { max: settings.max }).max),
					})
				: null;
		default:
			return null;
	}
};

export const formatRanking = (answers: TitledAnswer[], positions: Record<string, unknown>): string | null => {
	const ranked = answers.filter((answer) => typeof positions[answer.id] === "number");
	if (!ranked.length) return null;
	return ranked
		.sort((a, b) => (positions[a.id] as number) - (positions[b.id] as number))
		.map((answer, index) => `${index + 1}. ${answer.title ?? ""}`)
		.join(", ");
};

export const formatTextFields = (fields: TitledAnswer[], values: Record<string, unknown>): string | null => {
	const filled = fields.filter(
		(field) => typeof values[field.id] === "string" && (values[field.id] as string).trim(),
	);
	if (!filled.length) return null;
	if (fields.length === 1 && !fields[0].label) return values[fields[0].id] as string;
	return filled.map((field) => (field.label ? `${field.label}: ${values[field.id]}` : values[field.id])).join("; ");
};
