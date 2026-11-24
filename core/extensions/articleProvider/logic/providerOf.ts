import type { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import articleProviders from "@ext/articleProvider/logic/articleProviders";
import type { ProviderItemRef } from "@ext/articleProvider/models/types";

/** The provider that keeps this article, or nothing when it belongs to the catalog's own tree. */
const providerOf = (catalog: ReadonlyCatalog, article: Article): ProviderItemRef => {
	const id = article.ref.path.name;
	const provider = articleProviders(catalog).find((candidate) => candidate.getArticle(id) === article);
	return provider ? { id, type: provider.type } : null;
};

export default providerOf;
