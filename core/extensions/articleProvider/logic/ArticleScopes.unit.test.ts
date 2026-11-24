import type { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import ArticleScopes, { type ArticleScope } from "@ext/articleProvider/logic/ArticleScopes";

const catalogWith = (scopes: ArticleScopes, own: Record<string, Article> = {}) =>
	({
		articleScopes: scopes,
		customProviders: {
			fragmentProvider: { getArticle: (id: string) => own[id] },
			templateProvider: { getArticle: (id: string) => own[id] },
		},
	}) as unknown as ReadonlyCatalog;

const article = (name: string) => ({ name }) as unknown as Article;

const scopeOf = (articles: Record<string, Article>, owner: ReadonlyCatalog): ArticleScope => ({
	title: { en: "the scope" },
	resolve: jest.fn(async (_, id) => (articles[id] ? { article: articles[id], owner } : null)),
});

const failing = (): ArticleScope => ({
	title: { en: "the scope" },
	resolve: jest.fn(async () => {
		throw new Error("the scope source is unavailable");
	}),
});

describe("ArticleScopes", () => {
	test("refuses a second scope under a taken name", () => {
		const scopes = new ArticleScopes();
		scopes.register("workspace", scopeOf({}, null));

		expect(() => scopes.register("workspace", scopeOf({}, null))).toThrow("already registered");
	});

	test("unregistering removes only the scope it was returned for", () => {
		const scopes = new ArticleScopes();
		const unregisterFirst = scopes.register("workspace", scopeOf({}, null));
		unregisterFirst();
		const second = scopeOf({}, null);
		scopes.register("workspace", second);

		unregisterFirst();

		expect(scopes.get("workspace")).toBe(second);
	});
});

describe("ArticleProvider.resolve", () => {
	test("falls back through the scopes in registration order and stops at the first hit", async () => {
		const scopes = new ArticleScopes();
		const owner = catalogWith(new ArticleScopes());
		const first = scopeOf({}, owner);
		const second = scopeOf({ tpl: article("second") }, owner);
		const third = scopeOf({ tpl: article("third") }, owner);
		scopes.register("a", first);
		scopes.register("b", second);
		scopes.register("c", third);

		const resolved = await ArticleProvider.resolve(catalogWith(scopes), "template", "tpl");

		expect(resolved).toEqual({ article: article("second"), owner });
		expect(first.resolve).toHaveBeenCalledWith("template", "tpl");
		expect(third.resolve).not.toHaveBeenCalled();
	});

	test("asks only the named scope, even when the catalog has the id", async () => {
		const scopes = new ArticleScopes();
		const other = scopeOf({ x: article("other") }, null);
		const named = scopeOf({}, null);
		scopes.register("other", other);
		scopes.register("named", named);

		expect(
			await ArticleProvider.resolve(catalogWith(scopes, { x: article("own") }), "fragment", "x", "named"),
		).toBeNull();
		expect(other.resolve).not.toHaveBeenCalled();
	});

	test("does not ask the scopes when the catalog has the id", async () => {
		const scopes = new ArticleScopes();
		const fallback = scopeOf({ x: article("scope") }, null);
		scopes.register("fallback", fallback);
		const catalog = catalogWith(scopes, { x: article("own") });

		expect(await ArticleProvider.resolve(catalog, "fragment", "x")).toEqual({
			article: article("own"),
			owner: catalog,
		});
		expect(fallback.resolve).not.toHaveBeenCalled();
	});

	test("a scope whose reader throws counts as not having the id, and the next scope is still asked", async () => {
		const scopes = new ArticleScopes();
		const owner = catalogWith(new ArticleScopes());
		scopes.register("broken", failing());
		scopes.register("working", scopeOf({ x: article("working") }, owner));

		expect(await ArticleProvider.lookup(catalogWith(scopes), "fragment", "x")).toEqual({
			resolved: { article: article("working"), owner },
			unavailable: ["broken"],
		});
	});

	test("a named scope whose reader throws resolves to nothing instead of rejecting", async () => {
		const scopes = new ArticleScopes();
		scopes.register("broken", failing());

		await expect(ArticleProvider.resolve(catalogWith(scopes), "template", "x", "broken")).resolves.toBeNull();
	});
});

describe("Articles that take content from a scope", () => {
	const dependent = (name: string) => ({ name, markParseStale: jest.fn() }) as unknown as Article;
	const marks = (target: Article) => (target.markParseStale as jest.Mock).mock.calls.length;

	test("a change of a scope marks the articles recorded for it once each, and no others", () => {
		const scopes = new ArticleScopes();
		const embeds = dependent("embeds");
		const elsewhere = dependent("elsewhere");
		scopes.addDependent("workspace", embeds);
		scopes.addDependent("workspace", embeds);
		scopes.addDependent("other", elsewhere);

		expect(scopes.invalidate("workspace")).toBe(1);

		expect(marks(embeds)).toBe(1);
		expect(marks(elsewhere)).toBe(0);
		expect(scopes.dependenciesOf(elsewhere)).toEqual(["other"]);
	});

	test("a marked article is forgotten until a new parse records it again", () => {
		const scopes = new ArticleScopes();
		const embeds = dependent("embeds");
		scopes.addDependent("workspace", embeds);
		scopes.invalidate("workspace");

		expect(scopes.dependenciesOf(embeds)).toEqual([]);
		expect(scopes.invalidate("workspace")).toBe(0);

		scopes.addDependent("workspace", embeds);
		expect(scopes.invalidate("workspace")).toBe(1);
		expect(marks(embeds)).toBe(2);
	});

	test("lookup names each scope before it asks it, whether the scope has the id, lacks it or fails", async () => {
		const scopes = new ArticleScopes();
		const owner = catalogWith(new ArticleScopes());
		const heard: string[] = [];
		const lacking = scopeOf({}, owner);
		scopes.register("lacking", lacking);
		scopes.register("broken", failing());
		scopes.register("having", scopeOf({ x: article("having") }, owner));
		scopes.register("after", scopeOf({ x: article("after") }, owner));
		(lacking.resolve as jest.Mock).mockImplementationOnce(async () => {
			expect(heard).toEqual(["lacking"]);
			return null;
		});

		await ArticleProvider.lookup(catalogWith(scopes), "fragment", "x", undefined, (name) => heard.push(name));

		expect(heard).toEqual(["lacking", "broken", "having"]);
	});

	test("lookup names no scope when the catalog has the id", async () => {
		const scopes = new ArticleScopes();
		scopes.register("fallback", scopeOf({ x: article("scope") }, null));
		const heard: string[] = [];

		await ArticleProvider.lookup(catalogWith(scopes, { x: article("own") }), "fragment", "x", undefined, (name) =>
			heard.push(name),
		);

		expect(heard).toEqual([]);
	});
});
