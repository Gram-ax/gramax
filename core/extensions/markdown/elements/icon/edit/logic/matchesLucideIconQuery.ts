import UiLanguage from "@ext/localization/core/model/Language";
import {
	getCanonicalLucideIconCode,
	getLegacyLucideIconCode,
	getLucideIconAliases,
	getLucideIconLabel,
} from "@ext/markdown/elements/icon/edit/model/lucideIconAliases";

export const matchesLucideIconQuery = (code: string, query: string) => {
	const aliases = getLucideIconAliases(code);
	const canonicalCode = getCanonicalLucideIconCode(code);
	const legacyCode = canonicalCode && getLegacyLucideIconCode(canonicalCode);
	return (
		code.includes(query) ||
		canonicalCode?.includes(query) ||
		legacyCode?.includes(query) ||
		getLucideIconLabel(code, UiLanguage.ru).includes(query) ||
		getLucideIconLabel(code, UiLanguage.en).includes(query) ||
		aliases?.ru.some((alias) => alias.includes(query)) === true ||
		aliases?.en.some((alias) => alias.includes(query)) === true
	);
};
