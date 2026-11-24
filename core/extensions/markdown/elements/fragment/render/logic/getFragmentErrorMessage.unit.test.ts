import UiLanguage from "@ext/localization/core/model/Language";
import * as translate from "@ext/localization/locale/translate";
import getFragmentErrorMessage from "@ext/markdown/elements/fragment/render/logic/getFragmentErrorMessage";

const inLanguage = (language: UiLanguage) => jest.spyOn(translate, "getCurrentLanguage").mockReturnValue(language);

describe("fragment render error message", () => {
	afterEach(() => jest.restoreAllMocks());

	const title = { name: "workspace", title: { ru: "тестовой области", en: "the test scope" } };

	test("names the scope by the title given for the language the page is shown in", () => {
		const error = { reason: "not-found-in-scopes" as const, id: "qqqq", scopes: [title] };

		inLanguage(UiLanguage.ru);
		expect(getFragmentErrorMessage(error)).toBe("Фрагмент qqqq не найден ни в каталоге, ни в тестовой области");
		inLanguage(UiLanguage.en);
		expect(getFragmentErrorMessage(error)).toBe(
			"Fragment qqqq was found neither in the catalog nor in the test scope",
		);
	});

	test("shows where a fragment was expected in the catalog when the catalog was searched too", () => {
		const error = {
			reason: "not-found-in-scopes" as const,
			id: "nope",
			scopes: [title],
			path: ".gramax/fragments/nope.md",
		};

		inLanguage(UiLanguage.ru);
		expect(getFragmentErrorMessage(error)).toBe(
			"Фрагмент nope не найден ни в каталоге, ни в тестовой области. Путь в каталоге: .gramax/fragments/nope.md",
		);
		inLanguage(UiLanguage.en);
		expect(getFragmentErrorMessage(error)).toBe(
			"Fragment nope was found neither in the catalog nor in the test scope. Path in the catalog: .gramax/fragments/nope.md",
		);
	});

	test.each([
		["English when the page's language is missing", { en: "the test scope" }, "the test scope"],
		["the only language given, when English is missing too", { ru: "тестовой области" }, "тестовой области"],
		[
			"the scope's name, when no title is given at all",
			{},
			"Fragment qqqq was found neither in the catalog nor in workspace",
		],
	])("falls back to %s", (_, scopeTitle, shown) => {
		inLanguage("de" as UiLanguage);

		const scopes = [{ name: "workspace", title: scopeTitle }];
		expect(getFragmentErrorMessage({ reason: "not-found-in-scopes", id: "qqqq", scopes })).toContain(shown);
	});

	test("names the fragment, not a file, when its scope could not be read", () => {
		inLanguage(UiLanguage.ru);

		expect(getFragmentErrorMessage({ reason: "unavailable", id: "qqqq", scopes: [title] })).toBe(
			"Фрагмент qqqq не удалось прочитать в тестовой области",
		);
		expect(getFragmentErrorMessage({ reason: "unavailable", id: "qqqq", scopes: [] })).toBe(
			"Фрагмент qqqq не удалось прочитать",
		);
	});

	test("shows the path of a catalog fragment", () => {
		inLanguage(UiLanguage.en);

		expect(getFragmentErrorMessage({ reason: "not-found", id: "x", path: ".gramax/fragments/x.md" })).toBe(
			"Fragment x was not found in the catalog: .gramax/fragments/x.md",
		);
		expect(getFragmentErrorMessage({ reason: "failed", path: "fragments/nested/x.md" })).toBe(
			"Check the fragment file fragments/nested/x.md",
		);
	});

	test("takes an id from the markup literally, replacement patterns included", () => {
		inLanguage(UiLanguage.en);

		expect(getFragmentErrorMessage({ reason: "unknown-scope", id: "a$&b$'c", scope: "x$`y" })).toBe(
			"Fragment a$&b$'c refers to the scope x$`y, which this workspace does not have",
		);
	});

	test("names a fragment that includes itself in both languages", () => {
		const error = { reason: "cycle" as const, id: "self", path: "fragments/self.md" };

		inLanguage(UiLanguage.ru);
		expect(getFragmentErrorMessage(error)).toBe("Фрагмент self вставлен сам в себя: fragments/self.md");
		inLanguage(UiLanguage.en);
		expect(getFragmentErrorMessage(error)).toBe("Fragment self includes itself: fragments/self.md");
	});

	test("says what the scope that has not loaded its content says, in the page's language", () => {
		const text = { ru: "Фрагмент {{id}} появится", en: "Fragment {{id}} will appear" };
		const error = { reason: "scope-not-ready" as const, id: "a$&b", state: "loading" as const, text };

		inLanguage(UiLanguage.ru);
		expect(getFragmentErrorMessage(error)).toBe("Фрагмент a$&b появится");
		inLanguage("de" as UiLanguage);
		expect(getFragmentErrorMessage(error)).toBe("Fragment a$&b will appear");
	});

	test("keeps the old generic text when the render data carries no error", () => {
		inLanguage(UiLanguage.en);

		expect(getFragmentErrorMessage(undefined)).toBe(
			"Check if the path is correct and if the fragment file is in the repository",
		);
	});
});
