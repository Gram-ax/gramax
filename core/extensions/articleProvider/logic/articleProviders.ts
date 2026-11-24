import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";

const articleProviders = (catalog: ReadonlyCatalog): ArticleProvider[] =>
	Object.values(catalog.customProviders).filter(
		(provider): provider is ArticleProvider => provider instanceof ArticleProvider,
	);

export default articleProviders;
