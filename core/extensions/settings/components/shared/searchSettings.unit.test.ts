import { CATALOG_SEARCH_SETTINGS } from "@ext/catalog/actions/settings/logic/catalogSettingsRegistry";
import UiLanguage from "@ext/localization/core/model/UiLanguage";
import t from "@ext/localization/locale/translate";
import { APP_SETTINGS } from "@ext/settings/logic/appSettingsRegistry";
import { type SearchableSetting, searchSettings, splitByQuery, translateSettings } from "./searchSettings";

const settings: SearchableSetting[] = [
	{ id: "title", location: "general", title: "Название каталога", description: "Отображается в списке каталогов." },
	{ id: "style", location: "general", title: "Стиль", description: "Цветовой стиль карточки каталога." },
	{ id: "lfs.auto", location: "lfs", title: "Хранить новые вложения в LFS", keywords: ["большие файлы"] },
	{ id: "syntax", location: "advanced", title: "Язык разметки статей", keywords: ["markdown", "формат"] },
	{ id: "docroot", location: "storage", title: "Поддиректория", description: "Ещё одна папка в репозитории." },
];

const ids = (query: string) => searchSettings(settings, query).map((match) => match.id);

describe("searchSettings", () => {
	it("finds nothing for an empty or blank query", () => {
		expect(ids("")).toEqual([]);
		expect(ids("   ")).toEqual([]);
	});

	it("matches the title ignoring case", () => {
		expect(ids("СТИЛЬ")).toEqual(["style"]);
	});

	it("matches the description and the keywords", () => {
		expect(ids("репозитории")).toEqual(["docroot"]);
		expect(ids("Markdown")).toEqual(["syntax"]);
	});

	it("needs every word of the query, in any field", () => {
		expect(ids("файлы lfs")).toEqual(["lfs.auto"]);
		expect(ids("файлы стиль")).toEqual([]);
	});

	it("treats ё and е as the same letter", () => {
		expect(ids("еще")).toEqual(["docroot"]);
		expect(ids("ещё")).toEqual(["docroot"]);
	});

	it("puts title matches before description matches", () => {
		expect(ids("каталог")).toEqual(["title", "style"]);
		expect(ids("карточки")).toEqual(["style"]);
		expect(ids("стиль каталог")).toEqual(["style"]);
	});

	it.each([
		[UiLanguage.ru, "уве"],
		[UiLanguage.en, "notif"],
	])("finds notification pages in %s", (language, query) => {
		const catalogSettings = translateSettings(CATALOG_SEARCH_SETTINGS, (key) => t(key, language));
		const appSettings = translateSettings(APP_SETTINGS, (key) => t(key, language));

		expect(searchSettings(catalogSettings, query).map(({ location }) => location)).toEqual(
			expect.arrayContaining(["notifications", "notificationSubscribers"]),
		);
		expect(searchSettings(appSettings, query).map(({ location }) => location)).toContain("notifications");
	});
});

describe("splitByQuery", () => {
	it("returns the whole text unmarked when nothing matches", () => {
		expect(splitByQuery("Стиль", "lfs")).toEqual([{ text: "Стиль", match: false }]);
	});

	it("marks every occurrence of every word, keeping the original case", () => {
		expect(splitByQuery("Файлы LFS и файлы", "файлы lfs")).toEqual([
			{ text: "Файлы", match: true },
			{ text: " ", match: false },
			{ text: "LFS", match: true },
			{ text: " и ", match: false },
			{ text: "файлы", match: true },
		]);
	});

	it("marks a match written with ё when the query has е", () => {
		expect(splitByQuery("Ещё одна", "еще")).toEqual([
			{ text: "Ещё", match: true },
			{ text: " одна", match: false },
		]);
	});

	it("keeps match offsets after a letter whose lowercase is longer", () => {
		expect(splitByQuery("İzmir lfs", "lfs")).toEqual([
			{ text: "İzmir ", match: false },
			{ text: "lfs", match: true },
		]);
	});
});
