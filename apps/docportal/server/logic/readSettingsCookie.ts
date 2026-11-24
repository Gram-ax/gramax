import { SETTINGS_STORAGE_KEY } from "@ext/settings/logic/cachedSettingsStore";
import { parseSettingsCookie } from "@ext/settings/logic/cookieStorage";

export const readSettingsCookie = (header?: string): Record<string, unknown> | undefined => {
	try {
		return parseSettingsCookie(header, SETTINGS_STORAGE_KEY);
	} catch (error) {
		if (!(error instanceof URIError)) throw error;
	}
};
