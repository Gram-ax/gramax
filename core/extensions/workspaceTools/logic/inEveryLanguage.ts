import UiLanguage from "@ext/localization/core/model/Language";
import t, { type TranslationKey } from "@ext/localization/locale/translate";

export const inEveryLanguage = (key: TranslationKey): Record<UiLanguage, string> => ({
	[UiLanguage.ru]: t(key, UiLanguage.ru),
	[UiLanguage.en]: t(key, UiLanguage.en),
});
