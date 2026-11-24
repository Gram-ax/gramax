import UiLanguage, { acceptLanguageToUiLanguage } from "./Language";

describe("acceptLanguageToUiLanguage", () => {
	test.each([
		["ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7", UiLanguage.ru],
		["en-US,en;q=0.9", UiLanguage.en],
		["ru", UiLanguage.ru],
		[" RU-ru ;q=1", UiLanguage.ru],
	])("takes the primary subtag of the first tag in %s", (header, language) => {
		expect(acceptLanguageToUiLanguage(header)).toBe(language);
	});

	test.each([["de-DE,de;q=0.9"], [""], [undefined]])("knows no interface language for %s", (header) => {
		expect(acceptLanguageToUiLanguage(header)).toBeUndefined();
	});
});
