import type { AppConfig } from "@app/config/AppConfig";
import resolveBackendModule from "@app/resolveModule/backend";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import { setWebCatalogsDb } from "@app/resolveModule/rustcall/WebCatalogChanges";
import { mountCatalogsDb } from "@core/CatalogsDb/CatalogsDb";
import { span, traced } from "@ext/loggers/opentelemetry";
import type { CreateSearcherManagerArgs } from "@ext/serach/createSearcherManager";
import { SEARCH_INDEX_BASE } from "@ext/serach/modulith/consts";
import {
	buildIdentity,
	createModulithFileProviders,
	createModulithService,
	parseCacheWatchdog,
	removeOldSearchFolder,
	searchDataBase,
} from "@ext/serach/modulith/createModulithService";
import ModulithChatBotSearcher from "@ext/serach/modulith/ModulithChatBotSearcher";
import { ModulithSearcher } from "@ext/serach/modulith/ModulithSearcher";
import { removeLegacyIndex } from "@ext/serach/modulith/removeLegacyIndex";
import { RemoteModulithSearchClient } from "@ext/serach/modulith/search/RemoteModulithSearchClient";
import SearcherManager from "@ext/serach/SearcherManager";
import { UnavailableSearcher } from "@ext/serach/UnavailableSearcher";

export const createSearcherManager = async ({
	relations,
	parser,
	parserContextFactory,
	wm,
	config,
	tablesManager,
}: CreateSearcherManagerArgs) => {
	const remoteModulithClient = await createRemoteClient(config);
	const chatBotSearcher = remoteModulithClient ? new ModulithChatBotSearcher(remoteModulithClient, wm) : undefined;

	return await traced("web-search-create", async () => {
		try {
			const published = getExecutingEnvironment() === "static";
			const searchFolder = createModulithFileProviders(config.paths.data, searchDataBase(published));
			const fileProviders = published
				? searchFolder
				: createModulithFileProviders(config.paths.data, SEARCH_INDEX_BASE);
			if (!published) await removeOldSearchFolder(config.paths.data);
			if (!published) await removeLegacyIndex(searchFolder.articleStorageFileProvider);
			const localClient = await resolveBackendModule("getModulithSearchClient")(fileProviders);
			if (getExecutingEnvironment() === "web" && localClient.catalogsDb) setWebCatalogsDb(localClient.catalogsDb);
			if (global.VITE_ENVIRONMENT !== "test" && localClient.catalogsDb) mountCatalogsDb(localClient.catalogsDb);
			const resourceParseClient = await resolveBackendModule("getResourceParseClient")();
			const modulithService = await createModulithService({
				wm,
				parser,
				parserContextFactory,
				resourceParseClient,
				localClient,
				builtCatalogsStorage: fileProviders.articleStorageFileProvider,
				parseCacheStorage: published ? undefined : searchFolder.articleStorageFileProvider,
				buildIdentity: buildIdentity(config),
				parseCacheWatchdog: parseCacheWatchdog(),
				tablesManager,
				resourceSearchEnabled: config.search.resourceSearchEnabled,
			});
			relations.cachedBy((catalog) => modulithService.cachedLinks(catalog));
			return new SearcherManager(new ModulithSearcher(modulithService), chatBotSearcher);
		} catch (error) {
			span()?.recordException(error instanceof Error ? error : new Error(String(error)));
			span()?.addEvent("disabled", { capability: "local-search" });
			return new SearcherManager(new UnavailableSearcher(error), chatBotSearcher);
		}
	});
};

const createRemoteClient = async (config: AppConfig) => {
	if (getExecutingEnvironment() !== "static" || !config.portalAi.enabled) return undefined;
	try {
		const remote = await RemoteModulithSearchClient.create({
			apiUrl: config.portalAi.apiUrl,
			apiKey: config.portalAi.token,
			collectionName: config.portalAi.instanceName,
		});

		return remote.authAvailable && remote.serverAvailable ? remote.client : undefined;
	} catch (error) {
		span()?.recordException(error instanceof Error ? error : new Error(String(error)));
		return undefined;
	}
};
