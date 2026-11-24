import type UiLanguage from "@ext/localization/core/model/Language";
import t, { getCurrentLanguage } from "@ext/localization/locale/translate";

type PluralForm = "one" | "few" | "many" | "other";

const PLURAL_FORMS: readonly PluralForm[] = ["one", "few", "many", "other"];

export const pluralForm = (count: number, language: UiLanguage = getCurrentLanguage()): PluralForm => {
	const category = new Intl.PluralRules(language).select(count);
	return PLURAL_FORMS.includes(category as PluralForm) ? (category as PluralForm) : "other";
};

export const formatLinksCount = (count: number, language: UiLanguage = getCurrentLanguage()) =>
	`${count} ${t(`conditions.links.items.${pluralForm(count, language)}`, language)}`;
