import type UiLanguage from "@ext/localization/core/model/Language";
import aliases from "@ext/markdown/elements/icon/edit/data/lucideIconAliases.json";

export interface LucideIconAliases {
	title: Record<UiLanguage, string>;
	ru: string[];
	en: string[];
}

export const lucideIconAliases: Readonly<Record<string, LucideIconAliases>> = aliases;

export const getLegacyLucideIconCode = (code: string) => code.replace(/-(?=\d)/g, "");

const canonicalCodeByLegacyCode = Object.keys(lucideIconAliases).reduce<Map<string, string>>((result, code) => {
	const legacyCode = getLegacyLucideIconCode(code);
	if (legacyCode !== code) result.set(legacyCode, code);
	return result;
}, new Map());

export const getCanonicalLucideIconCode = (code: string) =>
	Object.hasOwn(lucideIconAliases, code) ? code : canonicalCodeByLegacyCode.get(code);

export const getLucideIconAliases = (code: string) => {
	const canonicalCode = getCanonicalLucideIconCode(code);
	return canonicalCode ? lucideIconAliases[canonicalCode] : undefined;
};

export const getLucideIconLabel = (code: string, language: UiLanguage) =>
	getLucideIconAliases(code)?.title[language] ?? code.replace(/^custom:/, "");
