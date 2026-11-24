import { cachedSettingsStore, getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import Theme, { resolveDefaultTheme, SYSTEM_THEME, subscribeToOsTheme } from "@ext/Theme/Theme";
import { useLayoutEffect } from "react";

export const validateTheme = (data: unknown, fallback: Theme = Theme.light): Theme => {
	if (typeof data !== "string") return fallback;
	if (data === Theme.dark) return Theme.dark;
	if (data === Theme.light) return Theme.light;
	return fallback;
};

export const resolveTheme = (setting: unknown): Theme =>
	setting === SYSTEM_THEME ? resolveDefaultTheme() : validateTheme(setting);

export const writeToDom = (theme: Theme) => {
	if (typeof document === "undefined") return;
	document.body.dataset.theme = theme;
	document.documentElement.className = theme;
};

export const useApplyTheme = () => {
	useLayoutEffect(() => {
		let applied: Theme | undefined;
		const apply = () => {
			const theme = resolveTheme(getCachedSetting("general.theme"));
			if (theme === applied) return;
			applied = theme;
			writeToDom(theme);
		};

		apply();
		const unsubscribeSettings = cachedSettingsStore.subscribe(apply);
		const unsubscribeOs = subscribeToOsTheme(apply);
		return () => {
			unsubscribeSettings();
			unsubscribeOs();
		};
	}, []);
};
