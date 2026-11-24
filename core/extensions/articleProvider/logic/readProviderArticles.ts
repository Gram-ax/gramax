import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import articleProviders from "@ext/articleProvider/logic/articleProviders";
import { addEvent, Level } from "@ext/loggers/opentelemetry";

const readProviderArticles = async (catalog: ReadonlyCatalog) => {
	// `readArticles`, not `getArticleList`: a provider that read once keeps answering from what it
	// read, and an article the sync has just brought in is exactly the one being asked about.
	await Promise.all(
		articleProviders(catalog).map((provider) =>
			provider.readArticles().catch((error) => {
				// Git rewrites `.gramax` under this read; one provider failing is not the diff failing.
				addEvent("provider-read-failed", Level.Important, { error: String(error), provider: provider.type });
			}),
		),
	);
};

export default readProviderArticles;
