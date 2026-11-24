import { SETTINGS_STORAGE_KEY } from "@ext/settings/logic/cachedSettingsStore";
import { parseSettingsCookie } from "@ext/settings/logic/cookieStorage";
import type Theme from "@ext/Theme/Theme";
import { validateTheme } from "@ext/Theme/utils";

/**
 * The theme the first byte of HTML has to carry. The `app-settings-cache` cookie is the user's own choice,
 * so it wins; `context.settings` holds only server-side overrides and may lack the theme entirely.
 * Without the cookie the page is rendered light and the client flips it to dark after hydration.
 */
export const getSsrTheme = (cookieHeader: string | undefined, serverTheme: unknown): Theme => {
	const settings = parseSettingsCookie(cookieHeader, SETTINGS_STORAGE_KEY) as
		| { general?: { theme?: unknown } }
		| undefined;
	return validateTheme(settings?.general?.theme ?? serverTheme);
};
