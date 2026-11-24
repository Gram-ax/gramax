import UiLanguage from "@ext/localization/core/model/Language";
import { getLucideIconLabel, lucideIconAliases } from "@ext/markdown/elements/icon/edit/model/lucideIconAliases";
import { icons } from "lucide-react";
import { matchesLucideIconQuery } from "./matchesLucideIconQuery";

describe("matchesLucideIconQuery", () => {
	test("finds an icon by a Russian synonym", () => {
		expect(matchesLucideIconQuery("search", "поиск")).toBe(true);
		expect(matchesLucideIconQuery("search", "лупа")).toBe(true);
		expect(matchesLucideIconQuery("search", "папка")).toBe(false);
	});

	test("finds an icon by an English synonym", () => {
		expect(matchesLucideIconQuery("search", "magnifier")).toBe(true);
		expect(matchesLucideIconQuery("search", "lookup")).toBe(true);
		expect(matchesLucideIconQuery("search", "folder")).toBe(false);
	});

	test("keeps matching the Lucide icon code", () => {
		expect(matchesLucideIconQuery("folder-open", "folder")).toBe(true);
		expect(matchesLucideIconQuery("folder-open", "open")).toBe(true);
	});

	test("finds a numeric Lucide icon by its canonical code aliases", () => {
		expect(matchesLucideIconQuery("arrow-up-1-0", "сортировка")).toBe(true);
		expect(matchesLucideIconQuery("arrow-up-1-0", "arrow-up10")).toBe(true);
		expect(matchesLucideIconQuery("arrow-up10", "arrow-up-1-0")).toBe(true);
		expect(getLucideIconLabel("arrow-up-1-0", UiLanguage.ru)).toBe("сортировка чисел от 1 до 0");
		expect(getLucideIconLabel("arrow-up10", UiLanguage.ru)).toBe("сортировка чисел от 1 до 0");
	});

	test("uses distinct localized titles for different icons", () => {
		expect(getLucideIconLabel("list", UiLanguage.ru)).toBe("список");
		expect(getLucideIconLabel("layout-list", UiLanguage.ru)).toBe("список-раскладка");

		for (const language of [UiLanguage.ru, UiLanguage.en]) {
			const titles = Object.keys(lucideIconAliases).map((code) => getLucideIconLabel(code, language));
			expect(new Set(titles).size).toBe(titles.length);
		}
	});

	test("falls back to an unknown custom icon code without reading object prototypes", () => {
		expect(getLucideIconLabel("constructor", UiLanguage.ru)).toBe("constructor");
		expect(getLucideIconLabel("__proto__", UiLanguage.en)).toBe("__proto__");
	});

	test("has Russian and English aliases for every available Lucide icon", () => {
		expect(Object.keys(lucideIconAliases)).toHaveLength(Object.keys(icons).length);
		expect(lucideIconAliases["arrow-up-1-0"]).toBeDefined();
		expect(lucideIconAliases["arrow-up10"]).toBeUndefined();
		Object.values(lucideIconAliases).forEach((aliases) => {
			expect(aliases.title.ru).not.toHaveLength(0);
			expect(aliases.title.en).not.toHaveLength(0);
			expect(aliases.ru).not.toHaveLength(0);
			expect(aliases.en).not.toHaveLength(0);
			aliases.ru.forEach((alias) => expect(alias).toMatch(/^[а-яё]+$/));
			aliases.en.forEach((alias) => expect(alias).toMatch(/^[a-z]+$/));
		});
	});
});
