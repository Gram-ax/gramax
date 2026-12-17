import type { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import articleProviders from "@ext/articleProvider/logic/articleProviders";
import type { ProviderItemRef } from "@ext/articleProvider/models/types";

/** The provider that keeps this article, or nothing when it belongs to the catalog's own tree. */
const providerOf = async (catalog: ReadonlyCatalog, article: Article): Promise<ProviderItemRef> => {
	const id = article.ref.path.name;
	for (const provider of articleProviders(catalog))
		if ((await provider.getArticle(id)) === article) return { id, type: provider.type };
	return null;
};

export default providerOf;
