import UiLanguage, { defaultLanguage } from "@ext/localization/core/model/UiLanguage";

export const toUiLanguage = (value: unknown): UiLanguage | undefined =>
	value === UiLanguage.en || value === UiLanguage.ru ? value : undefined;

export const resolveUiLanguage = (value: unknown): UiLanguage => toUiLanguage(value) ?? defaultLanguage;
