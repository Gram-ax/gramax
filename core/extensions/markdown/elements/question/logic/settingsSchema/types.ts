import type { TranslationKey } from "@ext/localization/locale/translate";
import type { QuestionSettingKey } from "@ext/markdown/elements/question/logic/questionAttrs";
import type { MatrixColumn, QuestionType } from "@ext/markdown/elements/question/types";

export type SettingsGroup = "field" | "limits" | "correct";

export type SettingKey =
	| QuestionSettingKey
	| "required"
	| "multiple"
	| "correctPosition"
	| "correctColumn"
	| (string & {});

export interface SettingsAnswer {
	id: string;
	title: string;
	correctPosition?: number | null;
	correctColumn?: string | null;
}

export interface SettingsContext {
	type: QuestionType;
	attrs: Record<string, unknown>;
	answers: SettingsAnswer[];
	columns: MatrixColumn[];
}

export type SettingOption = { value: string | number | boolean; label: TranslationKey; icon?: string };

interface FieldBase {
	key: SettingKey;
	group: SettingsGroup;
	label: TranslationKey;
	hint?: TranslationKey;
	visible?: (context: SettingsContext) => boolean;
}

type Placeholder = (context: SettingsContext) => string;

export type SettingField =
	| (FieldBase & { kind: "number"; placeholder: Placeholder })
	| (FieldBase & { kind: "text"; placeholder: Placeholder })
	| (FieldBase & { kind: "toggle" })
	| (FieldBase & { kind: "select"; options: SettingOption[]; empty?: TranslationKey; emptyIcon?: string });

export type SettingErrors = Partial<Record<SettingKey, string>>;

export interface QuestionTypeSchema {
	fields: SettingField[];
	inlineKeys: SettingKey[];
	summary: (context: SettingsContext) => string;
	validate: (context: SettingsContext) => SettingErrors;
}
