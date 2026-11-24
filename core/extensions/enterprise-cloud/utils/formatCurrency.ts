import { getCurrentLanguage } from "@ext/localization/locale/translate";

const CURRENCY_LOCALES = {
	ru: "ru-RU",
	en: "en-US",
} as const;

export const formatCurrency = (amount: number | string, currency: string): string => {
	const language = getCurrentLanguage();
	const locale = CURRENCY_LOCALES[language];
	const value = Number(amount);

	return new Intl.NumberFormat(locale, {
		style: "currency",
		currency,
		currencyDisplay: "narrowSymbol",
		trailingZeroDisplay: "stripIfInteger",
		maximumFractionDigits: 2,
		useGrouping: language === "ru" ? "min2" : "auto",
	}).format(value);
};
