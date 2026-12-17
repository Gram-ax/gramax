import { getContext } from "@core/Context/getContext";
import { getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import UiLanguage, { type ContentLanguage, resolveLanguage } from "../core/model/Language";
import en from "./locale.en";
import ru from "./locale.ru";
export type FormDefinition = {
	[name: string]: {
		name?: string;
		description?: string;
		props: { [prop: string]: { name: string; placeholder?: string; description?: string } };
	};
};

export type SystemProperty = {
	[name: string]: {
		name: string;
		values: { [key: string]: string };
	};
};

export type Locale = typeof en;
export type DefaultLocale = typeof defaultLocale;
export type TranslationKey = ObjectDotNotation<
	Omit<typeof defaultLocale, "properties.system"> & { forms: FormDefinition; properties: SystemProperty }
>;

const defaultLocale = en;
const locales = { [UiLanguage.ru]: ru, [UiLanguage.en]: en };

type BreakDownObject<O, R = void> = {
	[K in keyof O as string]: K extends string
		? R extends string
			? ObjectDotNotation<O[K], `${R}.${K}`>
			: ObjectDotNotation<O[K], K>
		: never;
};

type ObjectDotNotation<O, R = void> = O extends string
	? R extends string
		? R
		: never
	: BreakDownObject<O, R>[keyof BreakDownObject<O, R>];

export const getCurrentLanguage = (): UiLanguage => {
	return getContext()?.ui ?? resolveLanguage(getCachedSetting("general.language"));
};

const resolveTranslationMap = (language: UiLanguage) => locales[language] ?? defaultLocale;

export type TemplateValues = Record<string, string | number>;

/** Not global: a shared global regex carries `lastIndex` state between calls. */
export const placeholderPattern = /\{\{([\w-]+)\}\}/;

const globalPlaceholderPattern = new RegExp(placeholderPattern.source, "g");

/** An unknown placeholder is left as is, so a missing value stays visible. */
const applyValues = (text: string, values: TemplateValues) =>
	text.replace(globalPlaceholderPattern, (match, name) => (name in values ? String(values[name]) : match));

const resolve = (key: TranslationKey, language: UiLanguage) => {
	const locale = resolveTranslationMap(language);

	if (key.includes(".")) {
		const keys = key.split(".");
		let val = locale;
		for (const part of keys) {
			val = val?.[part];
			if (!val) return key;
		}
		return val;
	}

	return locale[key] ?? key;
};

/**
 * The second argument is placeholder values or a language to force; `UiLanguage` is a string enum.
 * Element placeholders go through `translateTemplate`: the server and CLI import this module, not React.
 */
const t = (key: TranslationKey, valuesOrLanguage?: TemplateValues | UiLanguage, language?: UiLanguage) => {
	if (!key) return;
	if (typeof valuesOrLanguage === "string") return resolve(key, valuesOrLanguage);

	const text = resolve(key, language ?? getCurrentLanguage());
	if (!valuesOrLanguage || typeof text !== "string") return text;
	return applyValues(text, valuesOrLanguage);
};

export const pluralize = (
	count: number,
	forms: {
		zero?: string;
		one: string;
		few: string;
		many: string;
	},
	addCount = true,
	prefix = "",
) => {
	const lastDigit = count % 10;
	const lastTwoDigits = count % 100;

	if (!addCount) {
		if (lastTwoDigits >= 11 && lastTwoDigits <= 19) return forms.many;
		return forms[lastDigit === 1 ? "one" : lastDigit >= 2 && lastDigit <= 4 ? "few" : "many"];
	}

	if (count === 0 && forms.zero) {
		return forms.zero;
	}
	if (lastTwoDigits >= 11 && lastTwoDigits <= 19) {
		return `${prefix}${count} ${forms.many}`;
	}
	if (lastDigit === 1) {
		return `${prefix}${count} ${forms.one}`;
	}
	if (lastDigit >= 2 && lastDigit <= 4) {
		return `${prefix}${count} ${forms.few}`;
	}
	return `${prefix}${count} ${forms.many}`;
};

/** The plural form of a translation key with `one`, `few` and `many`, by the rules of the interface language. */
export const pluralFormOf = (count: number, language = getCurrentLanguage()): "one" | "few" | "many" => {
	if (language !== UiLanguage.ru) return count === 1 ? "one" : "many";
	const lastDigit = count % 10;
	const lastTwoDigits = count % 100;
	if (lastTwoDigits >= 11 && lastTwoDigits <= 19) return "many";
	if (lastDigit === 1) return "one";
	if (lastDigit >= 2 && lastDigit <= 4) return "few";
	return "many";
};

export const hasTranslation = (key: TranslationKey): boolean => t(key, getCurrentLanguage()) !== key;

export const convertContentToUiLanguage = (l: ContentLanguage): UiLanguage =>
	UiLanguage[l] || resolveLanguage(getCachedSetting("general.language"));

export const tString = (key: string) => t(key as TranslationKey);

export default t;
