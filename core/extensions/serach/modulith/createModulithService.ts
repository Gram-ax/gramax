import type { AppConfig } from "@app/config/AppConfig";
import { env } from "@app/resolveModule/env";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import { BuiltCatalogs, type BuiltCatalogsStorage } from "@ext/serach/modulith/BuiltCatalogs";
import { SearchCaches } from "@ext/serach/modulith/cache/SearchCaches";
import { ModulithService, type ParseCacheWatchdog } from "@ext/serach/modulith/ModulithService";
import { PARSE_CACHE_VERSION } from "@ext/serach/modulith/parseCacheVersion";
import { SearchArticleParser } from "@ext/serach/modulith/parsing/SearchArticleParser";
import { reportParseCacheWatchdog } from "@ext/serach/modulith/reportParseCacheWatchdog";
import type { ResourceParseClient } from "@ext/serach/modulith/resourceParse/ResourceParseClient";
import type { ModulithSearchClient } from "@ext/serach/modulith/search/ModulithSearchClient";
import type { RemoteModulithSearchClient } from "@ext/serach/modulith/search/RemoteModulithSearchClient";
import type { TableDB } from "@ext/tableDB/table";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import { CACHE_DIR, MODULITH_BASE, SEARCH_DATA_BASE } from "./consts";

export interface CreateModulithServiceArgs {
	wm: WorkspaceManager;
	parser: MarkdownParser;
	parserContextFactory: ParserContextFactory;
	resourceParseClient: ResourceParseClient | undefined;
	localClient: ModulithSearchClient;
	builtCatalogsStorage: BuiltCatalogsStorage;
	/** Where the parse caches are kept; none keeps them in memory only. */
	parseCacheStorage: FileProvider | undefined;
	buildIdentity?: string;
	parseCacheWatchdog?: ParseCacheWatchdog;
	remoteClient?: RemoteModulithSearchClient;
	immediateIndexing?: boolean;
	tablesManager: TableDB;
	resourceSearchEnabled: boolean;
	failOnRemoteError?: boolean;
}

export async function createModulithService({
	wm,
	parser,
	parserContextFactory,
	resourceParseClient,
	localClient,
	builtCatalogsStorage,
	parseCacheStorage,
	buildIdentity,
	parseCacheWatchdog,
	remoteClient,
	immediateIndexing,
	tablesManager,
	resourceSearchEnabled,
	failOnRemoteError,
}: CreateModulithServiceArgs): Promise<ModulithService> {
	const sap = new SearchArticleParser({
		parser,
		parserContextFactory,
		resourceParseClient,
		remoteVersion: remoteClient?.version,
		tablesManager,
		buildIdentity,
	});
	const service = new ModulithService({
		localClient,
		remoteClient,
		wm,
		sap,
		builtCatalogs: new BuiltCatalogs(builtCatalogsStorage),
		caches: new SearchCaches(parseCacheStorage),
		parseCacheWatchdog,
		reportWatchdog: reportParseCacheWatchdog,
		immediateIndexing,
		resourceSearchEnabled,
		failOnRemoteError,
	});

	return service;
}

/**
 * The parse cache hits a pass checks against a parse from scratch, on every platform, so a parse change released
 * without a new `PARSE_CACHE_VERSION` is caught: one in a hundred cached articles of a catalog, at least one and at
 * most ten. `GX_PARSE_CACHE_WATCHDOG` set checks every hit, or the share it names (`0` none), unbounded.
 */
const DEFAULT_WATCHDOG: ParseCacheWatchdog = { share: 0.01, min: 1, max: 10 };

export const parseCacheWatchdog = (): ParseCacheWatchdog => {
	const set = globalThis.process?.env?.GX_PARSE_CACHE_WATCHDOG;
	if (!set) return DEFAULT_WATCHDOG;
	const share = Number(set);
	return { share: share >= 0 && share <= 1 ? share : 1, min: 0, max: Number.POSITIVE_INFINITY };
};

export const buildIdentity = (config: AppConfig): string | undefined => {
	if (config.isProduction) return PARSE_CACHE_VERSION;
	const commit = env("CI_COMMIT_SHA");
	return commit ? `${config.buildVersion} ${commit}` : undefined;
};

/** Where the search folder is in the app's data. A static site's folder is the one its builder wrote. */
export const searchDataBase = (published: boolean): Path => (published ? MODULITH_BASE : SEARCH_DATA_BASE);

/**
 * The search folder of an older version goes away: its index has no parse cache, and building the index anew once
 * costs what building it into the old folder would. A large folder takes a while to delete, so only the look is
 * awaited; the deletion, when there is one, goes on in the background.
 */
export const removeOldSearchFolder = async (dataPath: Path): Promise<{ deleted: Promise<void> } | undefined> => {
	const data = new DiskFileProvider(dataPath);
	if (!(await data.exists(MODULITH_BASE).catch(() => false))) return undefined;
	const deleted = data
		.delete(MODULITH_BASE)
		.catch((error) => addEvent("old-search-folder-delete-failed", Level.Important, { error: String(error) }));
	return { deleted };
};

export function createModulithFileProviders(
	basePath: Path,
	base = MODULITH_BASE,
): {
	cacheFileProvider: FileProvider;
	articleStorageFileProvider: FileProvider;
} {
	const modulithBase = basePath.join(base);
	const modulithCacheBase = modulithBase.join(CACHE_DIR);

	return {
		cacheFileProvider: new DiskFileProvider(modulithCacheBase),
		articleStorageFileProvider: new DiskFileProvider(modulithBase),
	};
}
