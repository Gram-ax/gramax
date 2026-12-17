import type { AppConfig } from "@app/config/AppConfig";
import resolveBackendModule from "@app/resolveModule/backend";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import { mountCatalogsDb } from "@core/CatalogsDb/CatalogsDb";
import { logWarn, span, traced } from "@ext/loggers/opentelemetry";
import type { CreateSearcherManagerArgs } from "@ext/serach/createSearcherManager";
import { SEARCH_DATA_BASE } from "@ext/serach/modulith/consts";
import {
	buildIdentity,
	createModulithFileProviders,
	createModulithService,
	parseCacheWatchdog,
	removeOldSearchFolder,
} from "@ext/serach/modulith/createModulithService";
import ModulithChatBotSearcher from "@ext/serach/modulith/ModulithChatBotSearcher";
import { ModulithSearcher } from "@ext/serach/modulith/ModulithSearcher";
import { RemoteSearchHealthchecker } from "@ext/serach/modulith/RemoteSearchHealthchecker";
import { SearchHealthchecker } from "@ext/serach/modulith/SearchHealthchecker";
import { RemoteModulithSearchClient } from "@ext/serach/modulith/search/RemoteModulithSearchClient";
import SearcherManager from "@ext/serach/SearcherManager";
import { UnavailableSearcher } from "@ext/serach/UnavailableSearcher";

export const createSearcherManager = async ({
	relations,
	config,
	wm,
	parser,
	parserContextFactory,
	tablesManager,
	healthcheckRegistry,
}: CreateSearcherManagerArgs) => {
	const remote = await createRemoteClient(config);

	if (remote && getExecutingEnvironment() === "docportal") {
		if (!remote.serverAvailable) logWarn("ai-server-unavailable");
		if (remote.serverAvailable && !remote.authAvailable) logWarn("ai-token-invalid");
	}

	const aiAvailable = Boolean(remote?.serverAvailable && remote?.authAvailable);
	const chatBotSearcher = remote?.client ? new ModulithChatBotSearcher(remote.client, wm) : undefined;
	if (remote?.client && healthcheckRegistry) {
		healthcheckRegistry.register(new RemoteSearchHealthchecker(remote?.client));
	}

	return await traced("node-search-create", async () => {
		try {
			const fileProviders = createModulithFileProviders(config.paths.data, SEARCH_DATA_BASE);
			await removeOldSearchFolder(config.paths.data);
			const localClient = await resolveBackendModule("getModulithSearchClient")(fileProviders);
			if (global.VITE_ENVIRONMENT !== "test" && localClient.catalogsDb) mountCatalogsDb(localClient.catalogsDb);
			const resourceParseClient = await resolveBackendModule("getResourceParseClient")();
			const modulithService = await createModulithService({
				wm,
				parser,
				parserContextFactory,
				resourceParseClient,
				localClient,
				builtCatalogsStorage: fileProviders.articleStorageFileProvider,
				parseCacheStorage: fileProviders.articleStorageFileProvider,
				buildIdentity: buildIdentity(config),
				parseCacheWatchdog: parseCacheWatchdog(),
				remoteClient: aiAvailable ? remote.client : undefined,
				immediateIndexing: true,
				tablesManager,
				resourceSearchEnabled: config.search.resourceSearchEnabled,
			});
			relations.cachedBy((catalog) => modulithService.cachedLinks(catalog));
			healthcheckRegistry?.register(new SearchHealthchecker(() => modulithService.getSearchHealth()));

			return {
				aiAvailable,
				searcherManager: new SearcherManager(new ModulithSearcher(modulithService), chatBotSearcher),
			};
		} catch (error) {
			healthcheckRegistry?.register(new SearchHealthchecker(() => ({ phase: "failed" })));
			span()?.recordException(error instanceof Error ? error : new Error(String(error)));
			span()?.addEvent("disabled", { capability: "local-search" });
			return {
				aiAvailable,
				searcherManager: new SearcherManager(new UnavailableSearcher(error), chatBotSearcher),
			};
		}
	});
};

const createRemoteClient = async (config: AppConfig) => {
	if (!config.portalAi.enabled) return undefined;
	try {
		return await RemoteModulithSearchClient.create({
			apiUrl: config.portalAi.apiUrl,
			apiKey: config.portalAi.token,
			collectionName: config.portalAi.instanceName,
		});
	} catch (error) {
		span()?.recordException(error instanceof Error ? error : new Error(String(error)));
		return undefined;
	}
};
