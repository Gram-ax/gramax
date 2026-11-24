enum Theme {
	dark = "dark",
	light = "light",
}

export const SYSTEM_THEME = "system";
export type ThemeSetting = Theme | typeof SYSTEM_THEME;

const darkSchemeQuery = (): MediaQueryList | undefined => {
	if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
	return window.matchMedia("(prefers-color-scheme: dark)");
};

// Lives here instead of Theme/utils.ts to stay importable from the settings
// schema without pulling in the cachedSettingsStore cycle.
export const osTheme = (): Theme | undefined => {
	const query = darkSchemeQuery();
	if (!query) return undefined;
	return query.matches ? Theme.dark : Theme.light;
};

export const resolveDefaultTheme = (): Theme => osTheme() ?? Theme.light;

export const subscribeToOsTheme = (onChange: () => void): (() => void) => {
	const query = darkSchemeQuery();
	query?.addEventListener("change", onChange);
	return () => query?.removeEventListener("change", onChange);
};

export default Theme;
