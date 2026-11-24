import HiddenRules from "@core/FileStructue/Rules/HiddenRules/HiddenRule";
import CustomArticlePresenter, { type StandInArticle } from "@core/SitePresenter/CustomArticlePresenter";
import type { PageError } from "@core/SitePresenter/types/ArticlePage";
import LocalizationRules from "@ext/localization/core/events/LocalizationEvents";

const presenter = new CustomArticlePresenter();

const pageErrorOf = (name: Parameters<CustomArticlePresenter["getArticle"]>[0], props?: Record<string, string>) =>
	(presenter.getArticle(name, props) as StandInArticle).pageError as PageError;

describe("A page that stands in for an article", () => {
	test("says why it is there, one reason per stand-in", () => {
		expect(pageErrorOf("Article404", { path: "guides/intro" })).toEqual({
			kind: "article-not-found",
			path: "guides/intro",
		});
		expect(pageErrorOf("Catalog404", { path: "no-such-catalog" })).toEqual({
			kind: "catalog-not-found",
			path: "no-such-catalog",
		});
		// Callers pass the whole path; the page is about the catalog, which is its first segment.
		expect(pageErrorOf("Catalog404", { path: "no-such-catalog/intro/deeper" })).toEqual({
			kind: "catalog-not-found",
			path: "no-such-catalog",
		});
		// A client that asked with nothing open sends no path at all, and there is none to quote.
		expect(pageErrorOf("Catalog404", { path: "" })).toEqual({ kind: "catalog-not-found", path: "" });
		expect(pageErrorOf("403")).toEqual({ kind: "forbidden" });
		expect(pageErrorOf("500", { path: "a/b.md", reason: "EACCES" })).toEqual({
			kind: "unknown",
			path: "a/b.md",
			reason: "EACCES",
		});
	});

	test("stands in for nothing going wrong when it is the welcome page", () => {
		expect(pageErrorOf("welcome")).toBeUndefined();
	});

	test("heads itself with what it is, not with the slug of the article it replaces", () => {
		const article = presenter.getArticle("Article404", { path: "guides/intro", logicPath: "guides/intro" });

		expect(article.getTitle()).toBe("Article not found");
	});

	test("carries the status of the page it stands in for", () => {
		const status = (code: number) => ({ type: "status", code });
		expect(presenter.getArticle("Article404", { path: "a" }).error).toEqual(status(404));
		expect(presenter.getArticle("Catalog404", { path: "a" }).error).toEqual(status(404));
		expect(presenter.getArticle("403").error).toEqual(status(403));
		expect(presenter.getArticle("500").error).toEqual(status(500));
		expect(presenter.getArticle("welcome").error).toBeUndefined();
	});
});

// The path travelled under one name and was read under another, so the page quoted an empty
// path back. Both rules are checked, because both had the same call.
describe("A rule that hides an item from the reader", () => {
	test("hands the 404 page the path the reader asked for", () => {
		const hidden = new HiddenRules(undefined, presenter).getItemFilter();
		const untranslated = new LocalizationRules(undefined, undefined, presenter).getItemFilter();

		const fromHidden = hidden.getErrorArticle("guides/secret") as StandInArticle;
		const fromUntranslated = untranslated.getErrorArticle("guides/en/intro") as StandInArticle;

		expect(fromHidden.pageError).toEqual({ kind: "article-not-found", path: "guides/secret" });
		expect(fromUntranslated.pageError).toEqual({ kind: "article-not-found", path: "guides/en/intro" });
	});
});
