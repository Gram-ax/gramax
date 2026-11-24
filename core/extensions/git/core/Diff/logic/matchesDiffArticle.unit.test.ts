import matchesDiffArticle from "./matchesDiffArticle";

describe("matchesDiffArticle", () => {
	test("совпадающие пути проходят", () => {
		expect(
			matchesDiffArticle(
				"docs",
				"docs/docs/catalog/settings/main-parameters.md",
				"docs/docs/catalog/settings/main-parameters.md",
			),
		).toBe(true);
	});

	test("скоуп в корневом сегменте не мешает совпадению", () => {
		expect(
			matchesDiffArticle(
				"docs",
				"docs:HEAD/docs/catalog/settings/main-parameters.md",
				"docs/docs/catalog/settings/main-parameters.md",
			),
		).toBe(true);
		expect(matchesDiffArticle("docs:HEAD", "docs:HEAD/a.md", "docs/a.md")).toBe(true);
	});

	test("скоуп на папке каталога, лежащего не в корне, не мешает совпадению", () => {
		const folder = ".workspace/tools";
		expect(
			matchesDiffArticle(folder, ".workspace/tools:HEAD/fragments/a.md", ".workspace/tools/fragments/a.md"),
		).toBe(true);
		expect(
			matchesDiffArticle(folder, ".workspace/tools:HEAD/fragments/a.md", ".workspace/tools/fragments/b.md"),
		).toBe(false);
	});

	test("двоеточие в имени статьи или папки не принимается за скоуп", () => {
		expect(matchesDiffArticle("docs", "docs/step:1.md", "docs/step:2.md")).toBe(false);
		expect(matchesDiffArticle("docs", "docs/a:b/x.md", "docs/a/x.md")).toBe(false);
		expect(matchesDiffArticle("docs", "docs:HEAD/notes/10:30.md", "docs/notes/10:45.md")).toBe(false);
		expect(matchesDiffArticle("docs", "docs/a%3Ab.md", "docs/a%3Ac.md")).toBe(false);
	});

	test("статья другого каталога не проходит", () => {
		expect(matchesDiffArticle("docs", "other:HEAD/a.md", "docs/a.md")).toBe(false);
	});

	test("статья другого языка не проходит", () => {
		// Ровно случай потери данных: в редакторе открыт en/app/settings, а сохранение целится
		// в русский main-parameters.
		expect(
			matchesDiffArticle(
				"docs",
				"docs/docs/catalog/settings/main-parameters.md",
				"docs/docs/en/app/settings/_index.md",
			),
		).toBe(false);
	});

	test("пустой путь не проходит", () => {
		expect(matchesDiffArticle("docs", "", "docs/docs/catalog/settings/main-parameters.md")).toBe(false);
		expect(matchesDiffArticle("docs", "docs/docs/catalog/settings/main-parameters.md", undefined)).toBe(false);
	});
});
