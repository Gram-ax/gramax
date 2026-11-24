import UiLanguage from "@ext/localization/core/model/UiLanguage";
import { cachedSettingsStore, getCachedSetting, SETTINGS_STORAGE_KEY } from "@ext/settings/logic/cachedSettingsStore";
import Theme from "@ext/Theme/Theme";
import { applyInitialUiLanguage } from "./applyInitialUiLanguage";

beforeEach(() => {
	cachedSettingsStore.getState().setFixed({});
	cachedSettingsStore.getState().set("general.language", UiLanguage.en);
	cachedSettingsStore.persist.clearStorage();
});

test("starts a visitor without a saved language in the rendered language", () => {
	applyInitialUiLanguage(UiLanguage.ru);

	expect(getCachedSetting("general.language")).toBe(UiLanguage.ru);
	expect(cachedSettingsStore.getState().appValues.general.language).toBe(UiLanguage.ru);
});

test.each(["true", '"old"', "42"])("ignores a primitive settings cache (%s)", (saved) => {
	localStorage.setItem(SETTINGS_STORAGE_KEY, saved);

	applyInitialUiLanguage(UiLanguage.ru);

	expect(getCachedSetting("general.language")).toBe(UiLanguage.ru);
});

test("reconciles the cached language with the rendered language and keeps the theme", () => {
	cachedSettingsStore.getState().set("general.theme", Theme.dark);

	applyInitialUiLanguage(UiLanguage.ru);

	expect(getCachedSetting("general.language")).toBe(UiLanguage.ru);
	expect(getCachedSetting("general.theme")).toBe(Theme.dark);
	expect(JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY)).state.values.general.language).toBe(UiLanguage.ru);
});
