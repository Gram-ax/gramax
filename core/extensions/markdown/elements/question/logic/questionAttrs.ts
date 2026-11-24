import type { QuestionSettings } from "@ext/markdown/elements/question/types";

type AttrKind = "number" | "string" | "boolean";

interface AttrSpec {
	kind: AttrKind;
	markdown?: string;
}

export const QUESTION_SETTING_ATTRS = {
	min: { kind: "number" },
	max: { kind: "number" },
	step: { kind: "number" },
	unit: { kind: "string" },
	placeholder: { kind: "string" },
	initial: { kind: "number" },
	correctValue: { kind: "number", markdown: "correct" },
	tolerance: { kind: "number" },
	correctMax: { kind: "number" },
	minLabel: { kind: "string" },
	maxLabel: { kind: "string" },
	preset: { kind: "string" },
	icon: { kind: "string" },
	rankCount: { kind: "number" },
	shuffle: { kind: "boolean" },
	correctOrder: { kind: "boolean" },
	notApplicable: { kind: "boolean" },
	minPerRow: { kind: "number" },
	maxPerRow: { kind: "number" },
	pinned: { kind: "boolean" },
} as const satisfies Record<string, AttrSpec>;

export type ScalarSettingKey = keyof typeof QUESTION_SETTING_ATTRS;

export type QuestionSettingKey = ScalarSettingKey | "columns";

export const QUESTION_SETTING_KEYS = [...Object.keys(QUESTION_SETTING_ATTRS), "columns"] as QuestionSettingKey[];

const markdownName = (key: ScalarSettingKey) => (QUESTION_SETTING_ATTRS[key] as AttrSpec).markdown ?? key;

const parseValue = (kind: AttrKind, value: unknown): number | string | boolean | null => {
	if (value === null || value === undefined || value === "") return null;
	if (kind === "boolean") return value === true || value === "true" ? true : null;
	if (kind === "string") return typeof value === "string" ? value : String(value);
	const parsed = typeof value === "number" ? value : Number(value);
	return Number.isFinite(parsed) ? parsed : null;
};

export const normalizeSettingValue = (key: string, value: unknown): unknown =>
	key in QUESTION_SETTING_ATTRS ? parseValue(QUESTION_SETTING_ATTRS[key as ScalarSettingKey].kind, value) : value;

export const parseSettingAttrs = (markdownAttrs: Record<string, unknown>): Record<ScalarSettingKey, unknown> =>
	Object.fromEntries(
		(Object.keys(QUESTION_SETTING_ATTRS) as ScalarSettingKey[]).map((key) => [
			key,
			parseValue(QUESTION_SETTING_ATTRS[key].kind, markdownAttrs[markdownName(key)]),
		]),
	) as Record<ScalarSettingKey, unknown>;

export const formatSettingAttrs = (nodeAttrs: Record<string, unknown>): Record<string, string> =>
	Object.fromEntries(
		(Object.keys(QUESTION_SETTING_ATTRS) as ScalarSettingKey[])
			.filter((key) => nodeAttrs[key] !== null && nodeAttrs[key] !== undefined && nodeAttrs[key] !== false)
			.map((key) => [markdownName(key), String(nodeAttrs[key])]),
	);

export const pickSettings = (source: object): QuestionSettings => {
	const attrs = source as Record<string, unknown>;
	return Object.fromEntries(
		QUESTION_SETTING_KEYS.filter((key) => attrs[key] !== null && attrs[key] !== undefined).map((key) => [
			key,
			attrs[key],
		]),
	) as QuestionSettings;
};

const HIDDEN_FROM_READER = new Set<QuestionSettingKey>(["correctValue", "tolerance", "correctMax"]);

export const pickReaderSettings = (attrs: object): QuestionSettings =>
	Object.fromEntries(
		Object.entries(pickSettings(attrs)).filter(([key]) => !HIDDEN_FROM_READER.has(key as QuestionSettingKey)),
	) as QuestionSettings;
