import UiLanguage from "@ext/localization/core/model/UiLanguage";
import { resolveUiLanguage } from "./uiLanguage";

test("preserves a supported bootstrap language", () => {
	expect(resolveUiLanguage(UiLanguage.ru)).toBe(UiLanguage.ru);
});

test("falls back when a configured language resolves to the enum constructor", () => {
	expect(resolveUiLanguage(Object.getPrototypeOf(UiLanguage).constructor)).toBe(UiLanguage.en);
});
