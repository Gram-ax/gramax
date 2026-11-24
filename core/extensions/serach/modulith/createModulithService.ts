import type { AppConfig } from "@app/config/AppConfig";
import { env, isServerMode } from "@app/resolveModule/env";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import { BuiltCatalogs, type BuiltCatalogsStorage } from "@ext/serach/modulith/BuiltCatalogs";
import { SearchCaches } from "@ext/serach/modulith/cache/SearchCaches";
import { ModulithService } from "@ext/serach/modulith/ModulithService";
import { SearchArticleParser } from "@ext/serach/modulith/parsing/SearchArticleParser";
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
	/** The share of cache hits each pass parses again to check them. */
	cacheVerifyShare?: number;
	remoteClient?: RemoteModulithSearchClient;
	immediateIndexing?: boolean;
	tablesManager: TableDB;
	resourceSearchEnabled: boolean;
	failOnRemoteError?: boolean;
	pauseResourceParsingOnCommit?: boolean;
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
	cacheVerifyShare,
	remoteClient,
	immediateIndexing,
	tablesManager,
	resourceSearchEnabled,
	failOnRemoteError,
	pauseResourceParsingOnCommit,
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
		cacheVerifyShare,
		immediateIndexing,
		resourceSearchEnabled,
		failOnRemoteError,
		pauseResourceParsingOnCommit,
	});

	return service;
}

/**
 * The share of parse cache hits a pass checks against a parse from scratch. `GX_CACHE_VERIFY` set checks every hit, or
 * the share it names (`0` none); a portal checks one in a hundred without it.
 */
export const cacheVerifyShare = (): number => {
	const verify = globalThis.process?.env?.GX_CACHE_VERIFY;
	if (!verify) return isServerMode() ? 0.01 : 0;
	const share = Number(verify);
	return share >= 0 && share <= 1 ? share : 1;
};

/**
 * What a build is: its version and the commit it was built from. A production image the commit does not reach, as
 * the portal's, is its version, which every release changes. A build from a working copy is none, and a cached parse
 * there lives no longer than the process — the parser may change without the version changing.
 */
export const buildIdentity = (config: AppConfig): string | undefined => {
	const commit = env("CI_COMMIT_SHA");
	if (commit) return `${config.buildVersion} ${commit}`;
	return config.isProduction ? config.buildVersion : undefined;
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
