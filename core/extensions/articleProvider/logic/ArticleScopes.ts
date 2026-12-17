import type { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { ItemID } from "@ext/articleProvider/models/types";
import type UiLanguage from "@ext/localization/core/model/Language";
import assert from "assert";

export type ScopedArticleType = "fragment" | "template";

export type ResolvedArticle = {
	article: Article;
	owner: ReadonlyCatalog;
};

/** Text per UI language, supplied by whoever registers the scope, so its wording stays out of the core dictionary. */
export type ScopeText = Partial<Record<UiLanguage, string>>;

export type ScopeTitle = ScopeText;

export type NamedScopeTitle = { name: string; title: ScopeTitle };

/** `text` stands in for a fragment of the scope: whole sentences, with `{{id}}` for its id. */
export type ScopeNotReady = { state: "loading" | "failed"; text: ScopeText };

export type ArticleScope = {
	/** Completes «не найден ни в каталоге, ни в …» in that grammatical form; picked by UI language when shown. */
	title: ScopeTitle;
	/** Asked when `resolve` found nothing; `null` when the scope has its content, and the id is not in it. */
	notReady?: () => Promise<ScopeNotReady | null>;
	/**
	 * `id` comes from markup, so it is never a safe file path. Return the same Article while its content is unchanged:
	 * search reads only the parse cached on it. No request context: embedded in an article (page, SSR, search, export),
	 * the result is shown to every reader of that article; only direct requests check the owner catalog.
	 */
	resolve: (type: ScopedArticleType, id: ItemID) => Promise<ResolvedArticle | null>;
	/** Resolves an exact material by its full path when duplicate filenames exist across subfolders of the scope. */
	resolveByPath?: (type: ScopedArticleType, path: string) => Promise<ResolvedArticle | null>;
};

export const hasNotReadyScope = async (scopes: ArticleScopes, names: string[]): Promise<boolean> => {
	for (const name of names) {
		if (await scopes.get(name)?.notReady?.()) return true;
	}
	return false;
};

type Dependent = { article: WeakRef<Article>; scopes: Set<string> };
type Dependents = { entries: Set<Dependent>; pruneAt: number };

const MIN_PRUNE_AT = 64;

export default class ArticleScopes {
	private _scopes = new Map<string, ArticleScope>();
	private _byArticle = new WeakMap<Article, Dependent>();
	private _byScope = new Map<string, Dependents>();

	register(name: string, scope: ArticleScope): () => void {
		assert(!this._scopes.has(name), `article scope '${name}' is already registered`);
		this._scopes.set(name, scope);

		return () => {
			if (this._scopes.get(name) === scope) this._scopes.delete(name);
		};
	}

	get(name: string): ArticleScope | undefined {
		return this._scopes.get(name);
	}

	names(): string[] {
		return Array.from(this._scopes.keys());
	}

	/** Records that the parse of `article` takes content from the scope `name`; before the scope is asked, not after. */
	addDependent(name: string, article: Article): void {
		let dependent = this._byArticle.get(article);
		if (!dependent) {
			dependent = { article: new WeakRef(article), scopes: new Set() };
			this._byArticle.set(article, dependent);
		}
		if (dependent.scopes.has(name)) return;
		dependent.scopes.add(name);

		let dependents = this._byScope.get(name);
		if (!dependents) {
			dependents = { entries: new Set(), pruneAt: MIN_PRUNE_AT };
			this._byScope.set(name, dependents);
		}
		dependents.entries.add(dependent);
		if (dependents.entries.size >= dependents.pruneAt) prune(dependents);
	}

	dependenciesOf(article: Article): string[] {
		return Array.from(this._byArticle.get(article)?.scopes ?? []);
	}

	/** Marks every live article recorded for `name` stale and forgets it until a new parse records it again. */
	invalidate(name: string): number {
		const dependents = this._byScope.get(name);
		if (!dependents) return 0;
		this._byScope.delete(name);

		let marked = 0;
		for (const dependent of dependents.entries) {
			dependent.scopes.delete(name);
			const article = dependent.article.deref();
			if (!article) continue;
			article.markParseStale();
			marked++;
		}
		return marked;
	}
}

const prune = (dependents: Dependents) => {
	for (const dependent of dependents.entries) if (!dependent.article.deref()) dependents.entries.delete(dependent);
	dependents.pruneAt = Math.max(MIN_PRUNE_AT, dependents.entries.size * 2);
};
