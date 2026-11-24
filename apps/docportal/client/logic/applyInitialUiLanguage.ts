import { cachedSettingsStore, getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import { toUiLanguage } from "../../shared/uiLanguage";

export const applyInitialUiLanguage = (serverLanguage: unknown): void => {
	const language = toUiLanguage(serverLanguage);
	if (!language || language === getCachedSetting("general.language")) return;
	const settings = cachedSettingsStore.getState();
	settings.set("general.language", language);
	settings.setManyApp({ "general.language": language });
};
