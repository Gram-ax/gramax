import type { QuestionType } from "@ext/markdown/elements/question/types";
import { matrixSchema } from "./matrix";
import { numberSchema } from "./number";
import { optionsSchema } from "./options";
import { rankingSchema } from "./ranking";
import { ratingSchema } from "./rating";
import { scaleSchema } from "./scale";
import { sliderSchema } from "./slider";
import type { QuestionTypeSchema, SettingField, SettingsContext } from "./types";

export type * from "./types";

const SCHEMAS: Partial<Record<QuestionType, QuestionTypeSchema>> = {
	one: optionsSchema,
	many: optionsSchema,
	select: optionsSchema,
	number: numberSchema,
	slider: sliderSchema,
	scale: scaleSchema,
	rating: ratingSchema,
	ranking: rankingSchema,
	matrix: matrixSchema,
};

export const getQuestionSchema = (type: QuestionType): QuestionTypeSchema | undefined => SCHEMAS[type];

const COMMON_KEYS = ["pinned"];

export const getSchemaKeys = (type: QuestionType): Set<string> => {
	const schema = SCHEMAS[type];
	return new Set<string>([
		...COMMON_KEYS,
		...(schema?.fields ?? []).map((field) => field.key),
		...(schema?.inlineKeys ?? []),
	]);
};

export const isFieldVisible = (field: SettingField, context: SettingsContext, isSurvey: boolean) =>
	(field.group !== "correct" || !isSurvey) && (field.visible?.(context) ?? true);
