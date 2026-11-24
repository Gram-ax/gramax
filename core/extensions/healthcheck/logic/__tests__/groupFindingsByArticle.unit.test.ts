import { groupFindingsByArticle } from "@ext/healthcheck/logic/groupFindingsByArticle";
import type { CatalogError } from "@ext/healthcheck/logic/Healthcheck";

const finding = (logicPath: string, value: string, extra: Partial<CatalogError["args"]> = {}) =>
	({
		code: "",
		message: "",
		args: { logicPath, value, title: logicPath, editorLink: `edit/${logicPath}`, ...extra },
	}) as CatalogError;

describe("groupFindingsByArticle", () => {
	test("an article with two broken links is one entry holding both links", () => {
		const articles = groupFindingsByArticle([
			finding("cat/tariffs", "./2025.md"),
			finding("cat/limits", "./old.md"),
			finding("cat/tariffs", "./2024.md"),
		]);

		expect(articles.map((a) => [a.logicPath, a.values.map((v) => v.value)])).toEqual([
			["cat/tariffs", ["./2025.md", "./2024.md"]],
			["cat/limits", ["./old.md"]],
		]);
	});

	test("a text-only finding that restates the rule adds no value to its article", () => {
		const [article] = groupFindingsByArticle([
			finding("cat/untitled", "Укажите название статьи", { isText: true }),
		]);

		expect(article.logicPath).toBe("cat/untitled");
		expect(article.values).toEqual([]);
	});

	test("an alias keeps its reason next to the path", () => {
		const [article] = groupFindingsByArticle([finding("cat/new", "legacy", { hint: "Занят статьей old" })]);

		expect(article.values).toEqual([{ value: "legacy", hint: "Занят статьей old" }]);
	});
});
