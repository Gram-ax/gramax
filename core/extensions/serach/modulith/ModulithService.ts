import { CATEGORY_ROOT_FILENAME } from "@app/config/const";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import { isWebWorkspacePath, webCatalogsDb, withWebIndex } from "@app/resolveModule/rustcall/WebCatalogChanges";
import { DependencyCheck } from "@core/ContentCache/ContentCache";
import type { Dependency } from "@core/ContentCache/Dependency";
import { snapshotOf, snapshotWithin, workspaceDependencies } from "@core/ContentCache/WorkspaceFingerprints";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import type { CatalogFilesUpdated } from "@core/FileStructue/Catalog/CatalogEvents";
import isCatalogListed from "@core/FileStructue/Catalog/isCatalogListed";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { Item } from "@core/FileStructue/Item/Item";
import type { CachedLinksOf } from "@core/Resource/ArticleRelations";
import { AsyncNotifier } from "@core/utils/AsyncNotifier";
import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import serializeError from "@ext/errorHandlers/logic/serializeError";
import { resolveRootCategory } from "@ext/localization/core/catalogExt";
import type UiLanguage from "@ext/localization/core/model/Language";
import { resolveLanguage } from "@ext/localization/core/model/Language";
import { addEvent, Level, traced } from "@ext/loggers/opentelemetry";
import type { PropertyValue } from "@ext/properties/models";
import SecurityRules from "@ext/security/logic/SecurityRules";
import {
	normalizeArticleProperties,
	normalizeCatalogProperties,
} from "@ext/serach/components/utils/normalizeProperties";
import type { BuiltCatalogs } from "@ext/serach/modulith/BuiltCatalogs";
import type {
	CatalogCache,
	CatalogCacheLease,
	ParseCache,
	ParsedSearchArticle,
	SearchCaches,
} from "@ext/serach/modulith/cache/SearchCaches";
import { getArticleId, getCatalogId } from "@ext/serach/modulith/parsing/getArticleId";
import { PdfIndexPass } from "@ext/serach/modulith/parsing/PdfIndexPass";
import type { ResourcesInfo, SearchArticleParser } from "@ext/serach/modulith/parsing/SearchArticleParser";
import type {
	ArticleLanguage,
	RemoteSearchArticle,
	SearchArticle,
	SearchArticleCatalogMetadata,
	SearchArticleFileMetadata,
	SearchArticleFilter,
	SearchArticleItemMetadata,
	SearchArticleKey,
} from "@ext/serach/modulith/SearchArticle";
import type { SearchRuntimeHealth } from "@ext/serach/modulith/SearchHealthchecker";
import { filterSearchResultByView } from "@ext/serach/modulith/search/filterSearchResultByView";
import type {
	SearchResult as ClientSearchResult,
	SearchResultItem as ClientSearchResultItem,
	ModulithSearchClient,
} from "@ext/serach/modulith/search/ModulithSearchClient";
import type { RemoteModulithSearchClient } from "@ext/serach/modulith/search/RemoteModulithSearchClient";
import { collectText } from "@ext/serach/modulith/utils/collectText";
import { getLang } from "@ext/serach/modulith/utils/getLang";
import { getValidCatalogItems } from "@ext/serach/modulith/utils/getValidCatalogItems";
import { resolveUsageSelection } from "@ext/serach/modulith/utils/resolveUsageSelection";
import { trimAroundHighlights } from "@ext/serach/modulith/utils/trimAroundHighlights";
import { CATALOG_PARALLEL_LIMIT, type IndexingProgress, WorkspaceState } from "@ext/serach/modulith/WorkspaceState";
import type {
	InProgressItem,
	MaterialUsageEvent,
	MaterialUsageItem,
	MaterialUsageQuery,
	ProgressArgs,
	PropertyFilter,
	ResourceFilter,
	SearcherProgressGenerator,
	SearchResultItem,
	SearchResultMarkItem,
	SearchResultParagraphItem,
} from "@ext/serach/Searcher";
import { sameMaterialIdentity } from "@ext/serach/Searcher";
import type { FsEventDto } from "@ext/Watchers/FsEvent";
import type { Workspace } from "@ext/workspace/Workspace";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import type { Article as ModulithArticle } from "@ics/article-search/article";
import { ArticleItemCollector } from "@ics/article-search/article";
import {
	AggregateProgress,
	andFilter,
	containsFilter,
	eqFilter,
	type Filter,
	inFilter,
	isEmptyFilter,
	notFilter,
	orFilter,
	type ProgressCallback,
} from "@ics/article-search-utils";

/** The share of a catalog's cached articles a pass parses again to check their entries, held within `min` and `max`. */
export interface ParseCacheWatchdog {
	share: number;
	min: number;
	max: number;
}

/** `count` of `items` at random, each at most once. */
const randomPick = <T>(items: T[], count: number): T[] => {
	const pool = [...items];
	for (let i = 0; i < count; i++) {
		const j = i + Math.floor(Math.random() * (pool.length - i));
		[pool[i], pool[j]] = [pool[j], pool[i]];
	}
	return pool.slice(0, count);
};

export interface ModulithServiceOptions {
	localClient: ModulithSearchClient;
	remoteClient?: RemoteModulithSearchClient;
	wm: WorkspaceManager;
	sap: SearchArticleParser;
	builtCatalogs: BuiltCatalogs;
	caches: SearchCaches;
	/** None checks no hit: see `parseCacheWatchdog` in `createModulithService.ts`. */
	parseCacheWatchdog?: ParseCacheWatchdog;
	/** Hears the articles whose cache entry a check found stale, by their logic paths, once per catalog and pass. */
	reportWatchdog?: (catalog: string, articles: string[]) => void;
	immediateIndexing?: boolean;
	resourceSearchEnabled?: boolean;
	failOnRemoteError?: boolean;
}

const PROGRESS_UPDATE_TIMEOUT_MS = 500;

const RESOURCE_ARTICLES_UPDATE_BUFFER_SIZE = 20;
// Attachments are sent to the index once this much of their text is gathered, and the next are parsed only after it
// is written: on the RSHB catalogs up to 25 updates were in flight at once, one of them with 46 million characters.
const RESOURCE_UPDATE_BUFFER_CHARS = 4 * 1024 * 1024;

// A write that lands during a recovery leaves its revision unconfirmed: the pass is repeated this many times at most.
const WEB_RECOVERY_ATTEMPTS = 2;

const COMMIT_DEBOUNCE_TIME_MS = 5000;
// A reload loses what was indexed since the last commit; each commit rewrites the whole index file.
const REQUIRED_COMMIT_DEBOUNCE_TIME_MS = 15 * 1000;
// A commit of a large index takes seconds, tens of them under load, and attachments wait for it: commits are spaced
// out so that they take at most a tenth of the time.
const REQUIRED_COMMIT_DURATION_FACTOR = 10;

interface UsageCatalogSnapshot {
	catalog: ReadonlyCatalog;
	articlePaths: string[];
	branch?: string;
	changes: number;
	dependencies: Dependency[];
}

const usageUnavailable = () => new DefaultError(null, undefined, { messageTemplate: { key: "try-again", values: {} } });

export class ModulithService {
	private _idleCommitTimer: ReturnType<typeof setTimeout> | undefined;
	private _requiredCommitTimer: ReturnType<typeof setTimeout> | undefined;
	private _lastCommitDurationMs = 0;
	private _activeUpdates = 0;
	private _commitPromise: Promise<void> | undefined;
	private _needCommitAfterCurrent = false;
	private readonly _updatesIdle = new Set<() => void>();
	private _quiescence: Promise<void> | undefined;
	private readonly _stateByWorkspace = new Map<WorkspacePath, WorkspaceState>();
	private readonly _purgedUnlisted = new Set<string>();
	/** Catalogs whose last pass could not read everything: the web does not confirm them as indexed. */
	private readonly _incompletePasses = new Set<string>();
	/** The revision of the web's queue of writes each workspace last recovered at, and the recovery running now. */
	/** The search key and revision each workspace's last recovery settled at: another key is another index state. */
	private readonly _recoveredAt = new Map<string, { key: string; revision: number }>();
	private readonly _recovering = new Map<string, Promise<void>>();
	private readonly _treesCheckedAt = new Map<string, number>();

	constructor(private readonly _options: ModulithServiceOptions) {
		_options.localClient.onIndexReopened?.(() => this._onIndexReopened());

		// Because of events handling cli and test process unnecessarily hangs
		//   until all events are processed
		// getExecutingEnvironment() returns "docportal" for test environment
		//   so we need to check global.VITE_ENVIRONMENT instead
		// TODO: refactor event handling
		if (getExecutingEnvironment() === "cli" || global?.VITE_ENVIRONMENT === "test") return;

		_options.wm.onCatalogChange((change) => {
			void traced("search-catalog-change", () => this._onCatalogFilesUpdated(change)).catch(() => {});
		});

		_options.wm.onCatalogFsChange(({ catalogName, events }) => {
			void traced("search-catalog-fs-change", () => this._onFsChange(catalogName, events)).catch(() => {});
		});

		_options.wm.onCatalogAdd(({ catalog }) => {
			void traced("search-catalog-add", () => this._onCatalogAdd(catalog)).catch(() => {});
		});

		_options.wm.onCatalogRemove(({ name }) => {
			void traced("search-catalog-remove", () => this._onCatalogRemove(name)).catch(() => {});
		});

		if (_options.immediateIndexing) {
			void traced("search-catalogs-read", () => this._readAllCatalogs()).catch(() => {});
		}
	}

	/** The next pass checks every catalog against the index again and sends what it lacks. */
	private _onIndexReopened(): void {
		for (const state of this._stateByWorkspace.values()) state.resetIndexedCatalogs();
	}

	async indexVersion(): Promise<number> {
		return (await this._getOrCreateState(this._options.wm.current())).indexVersion;
	}

	/**
	 * The links of a catalog's articles as the search's last parse of each recorded them: see `ArticleRelations`.
	 * The catalog's own articles are looked up in it, not through the workspace: a catalog that is loading, healing
	 * name collisions, asks this of itself, and the workspace would wait for that very load.
	 */
	async cachedLinks(catalog: ReadonlyCatalog): Promise<CachedLinksOf> {
		const workspace = this._options.wm.maybeCurrent();
		if (!workspace) return async () => undefined;
		const wsPath = workspace.path();
		const state = await this._getOrCreateState(workspace);
		const language = resolveLanguage();
		const recipe = await this._recipe(state, language);
		const cache = await this._options.caches.cacheUnder(wsPath, catalog.name, recipe);
		if (!cache) return async () => undefined;
		const check = new DependencyCheck(workspaceDependencies(snapshotWithin(catalog, workspace)));
		return async (article) => {
			const links = (await cache.take(getArticleId(wsPath, article.logicPath), check))?.links;
			if (links && (await this._options.sap.linksStillMatch(catalog, article, language, links))) return links;
		};
	}

	async *materialUsages(query: MaterialUsageQuery): AsyncGenerator<MaterialUsageEvent, void, void> {
		const workspace = this._options.wm.current();
		const { ctx, signal, coverage } = query;
		if (signal?.aborted) return;
		if (workspace.path() !== query.workspacePath) throw usageUnavailable();
		await this._validateUsageSelection(workspace, query);
		const membership = this._usageMembership(workspace, query);
		const names = coverage.type === "workspace" ? [...membership.keys()] : [coverage.catalogName];
		if (coverage.type !== "workspace" && !membership.has(coverage.catalogName)) throw usageUnavailable();
		const state = await this._getOrCreateState(workspace);
		const snapshots: UsageCatalogSnapshot[] = [];
		const failedCatalogs: Extract<MaterialUsageEvent, { type: "partial" }>["failedCatalogs"] = [];
		let incomplete = false;
		const markChanged = async (catalog: ReadonlyCatalog) => {
			incomplete = true;
			const base = workspace.getAllCatalogs().get(catalog.name);
			if (
				!base ||
				!SecurityRules.canReadCatalog(ctx.user, base.perms, catalog.name) ||
				failedCatalogs.some((failed) => failed.name === catalog.name)
			)
				return;
			failedCatalogs.push({
				name: catalog.name,
				title: base.props.title ?? catalog.name,
				pathname: await base.getPathname(),
				diagnostic: { reason: "changed" },
			});
		};

		for (const name of names) {
			if (signal?.aborted) return;
			if (this._options.wm.current() !== workspace) {
				incomplete = true;
				break;
			}
			const base = workspace.getAllCatalogs().get(name);
			if (!base || !SecurityRules.canReadCatalog(ctx.user, base.perms, name)) {
				incomplete = true;
				continue;
			}
			let portion: Extract<MaterialUsageEvent, { type: "catalog" }>;
			try {
				const catalog = await workspace.getCatalog(name, ctx);
				if (!catalog) throw usageUnavailable();
				const release = await state.lockCatalogIndexing(catalog.name);
				try {
					if (signal?.aborted) return;
					const result = await this._catalogMaterialUsages(workspace, state, catalog, query);
					if (signal?.aborted) return;
					portion = result.portion;
					snapshots.push(result.snapshot);
					if (result.unavailableArticles.length)
						failedCatalogs.push({
							...portion.catalog,
							pathname: await base.getPathname(),
							diagnostic: { reason: "content-unavailable", articles: result.unavailableArticles },
						});
				} finally {
					release();
				}
			} catch (error) {
				if (signal?.aborted) return;
				if (!(error instanceof DefaultError)) throw error;
				if (coverage.type === "article") throw error;
				failedCatalogs.push({
					name,
					title: base.props.title ?? name,
					pathname: await base.getPathname(),
					diagnostic: { reason: "catalog-unavailable" },
					error: serializeError(error),
				});
				continue;
			}
			if (signal?.aborted) return;
			yield portion;
		}

		const check = new DependencyCheck(workspaceDependencies(snapshotOf(workspace)));
		for (const snapshot of snapshots) {
			if (signal?.aborted) return;
			try {
				if (!(await this._usageSnapshotHolds(workspace, state, query, snapshot, check)))
					await markChanged(snapshot.catalog);
			} catch (error) {
				if (!(error instanceof DefaultError)) throw error;
				const { catalog } = snapshot;
				const existing = failedCatalogs.find((failed) => failed.name === catalog.name);
				if (existing) existing.error = serializeError(error);
				if (!existing && SecurityRules.canReadCatalog(ctx.user, catalog.perms, catalog.name))
					failedCatalogs.push({
						name: catalog.name,
						title: catalog.props.title ?? catalog.name,
						pathname: await catalog.getPathname(),
						diagnostic: { reason: "catalog-unavailable" },
						error: serializeError(error),
					});
				incomplete = true;
			}
		}
		if (signal?.aborted) return;
		let error: Extract<MaterialUsageEvent, { type: "partial" }>["error"];
		try {
			await this._validateUsageSelection(workspace, query);
		} catch (failure) {
			if (!(failure instanceof DefaultError)) throw failure;
			error = serializeError(failure);
			incomplete = true;
		}
		if (signal?.aborted) return;
		for (const { catalog, changes } of snapshots)
			if (state.catalogChanges(catalog.name) !== changes) await markChanged(catalog);
		if (signal?.aborted) return;
		const currentMembership = this._usageMembership(workspace, query);
		const membershipChanged =
			coverage.type === "workspace"
				? membership.size !== currentMembership.size ||
					[...membership].some(([name, path]) => currentMembership.get(name) !== path)
				: currentMembership.get(coverage.catalogName) !== membership.get(coverage.catalogName);
		if (this._options.wm.current() !== workspace || membershipChanged) incomplete = true;
		if (incomplete || failedCatalogs.length) {
			const visibleFailedCatalogs = failedCatalogs.filter(
				(catalog) =>
					this._options.wm.current() === workspace &&
					currentMembership.get(catalog.name) === membership.get(catalog.name),
			);
			yield { type: "partial", failedCatalogs: visibleFailedCatalogs, ...(error ? { error } : {}) };
		} else yield { type: "complete", failedCatalogs: [] };
	}

	private _usageMembership(workspace: Workspace, query: MaterialUsageQuery): Map<string, string> {
		return new Map(
			[...workspace.getAllCatalogs()]
				.filter(([name, entry]) => SecurityRules.canReadCatalog(query.ctx.user, entry.perms, name))
				.map(([name, entry]) => [name, entry.basePath.value]),
		);
	}

	private async _usageSnapshotHolds(
		workspace: Workspace,
		state: WorkspaceState,
		query: MaterialUsageQuery,
		snapshot: UsageCatalogSnapshot,
		check: DependencyCheck,
	): Promise<boolean> {
		const { catalog, changes, branch, articlePaths, dependencies } = snapshot;
		const base = workspace.getAllCatalogs().get(catalog.name);
		if (!base || !SecurityRules.canReadCatalog(query.ctx.user, base.perms, catalog.name)) return false;
		const current = await workspace.getCatalog(catalog.name, query.ctx);
		if (!current || current.deref !== catalog.deref) return false;
		const currentBranch = current.repo.storage ? await current.repo.gvc.getCurrentBranchName() : undefined;
		return (
			state.catalogChanges(catalog.name) === changes &&
			currentBranch === branch &&
			JSON.stringify(this._usageArticles(current, query).map((article) => article.ref.path.value)) ===
				JSON.stringify(articlePaths) &&
			(await Promise.all(dependencies.map((dependency) => check.holds(dependency)))).every(Boolean)
		);
	}

	private _usageArticles(catalog: ReadonlyCatalog, query: MaterialUsageQuery): Article[] {
		const canRead = new SecurityRules(query.ctx.user).getItemFilter();
		return getValidCatalogItems(catalog).filter((article) => canRead(article, catalog));
	}

	private async _validateUsageSelection(
		workspace: Workspace,
		{ material, selectionReference, ctx }: MaterialUsageQuery,
	): Promise<void> {
		if (!(await resolveUsageSelection(workspace, ctx, selectionReference, material))) throw usageUnavailable();
	}

	private async _catalogMaterialUsages(
		workspace: Workspace,
		state: WorkspaceState,
		catalog: ReadonlyCatalog,
		query: MaterialUsageQuery,
	) {
		const { material, selectionReference, coverage } = query;
		const allArticles = this._usageArticles(catalog, query);
		const articles =
			coverage.type === "article"
				? allArticles.filter(
						(article) =>
							article.ref.path.value === coverage.articlePath &&
							getLang(article.logicPath, catalog.props.language, catalog.props.supportedLanguages) ===
								coverage.language,
					)
				: allArticles;
		if (coverage.type === "article" && articles.length !== 1) throw usageUnavailable();
		const changes = state.catalogChanges(catalog.name);
		const branch = catalog.repo.storage ? await catalog.repo.gvc.getCurrentBranchName() : undefined;
		const fresh = new Map<string, ParsedSearchArticle>();
		const { cache, check, release } = await this._parseCatalogArticles(
			state,
			workspace.getFileProvider(),
			catalog,
			workspace.path(),
			articles,
			{
				workspace,
				requireFragmentDiagnostics: true,
				verifyHits: false,
				purpose: "material-usages",
				onParsed: (id, parsed) => fresh.set(id, parsed),
			},
		);
		try {
			const items: MaterialUsageItem[] = [];
			const dependencies: Dependency[] = [];
			const unavailableArticles: { title: string; pathname: string }[] = [];
			for (const article of articles) {
				const id = getArticleId(workspace.path(), article.logicPath);
				const parsed = fresh.get(id);
				const entry = parsed?.value ?? (await cache.take(id, check));
				if (
					!entry ||
					entry.fragmentErrors === undefined ||
					parsed?.materialUsagesAvailable === false ||
					entry.fragmentErrors.some((reason) => reason === "unavailable" || reason === "scope-not-ready") ||
					!entry.materialChains
				)
					unavailableArticles.push({
						title: article.getTitle(),
						pathname: await catalog.getPathname(article),
					});
				if (!entry) continue;
				const reads = parsed?.dependencies.list ?? cache.dependenciesOf(id) ?? [];
				dependencies.push(...reads);
				for (const chain of entry.materialChains ?? []) {
					if (!sameMaterialIdentity(material, chain.at(-1).material)) continue;
					const language = getLang(
						article.logicPath,
						catalog.props.language,
						catalog.props.supportedLanguages,
					);
					items.push({
						catalog: { name: catalog.name, title: catalog.props.title ?? catalog.name },
						article: {
							path: article.ref.path.value,
							pathname: await catalog.getPathname(article),
							title: article.getTitle(),
							language,
						},
						target: {
							material,
							selectionReference,
							consumer: { catalogName: catalog.name, articlePath: article.ref.path.value, language },
							chain,
						},
					});
					break;
				}
			}
			const retained = getValidCatalogItems(catalog.deref);
			cache.retain(new Set(retained.map((article) => getArticleId(workspace.path(), article.logicPath))));
			return {
				portion: {
					type: "catalog" as const,
					catalog: { name: catalog.name, title: catalog.props.title ?? catalog.name },
					items,
				},
				snapshot: {
					catalog,
					changes,
					branch,
					articlePaths: allArticles.map((article) => article.ref.path.value),
					dependencies,
				},
				unavailableArticles,
			};
		} finally {
			await release();
		}
	}

	waitForQuiescence(): Promise<void> {
		this._quiescence ??= this._waitForQuiescence().finally(() => {
			this._quiescence = undefined;
		});
		return this._quiescence;
	}

	withMeasurement<T>(
		work: (
			runtime: Pick<ModulithServiceOptions, "sap" | "caches" | "localClient" | "resourceSearchEnabled">,
		) => Promise<T>,
	): Promise<T> {
		return work({
			sap: this._options.sap,
			caches: this._options.caches,
			localClient: this._options.localClient,
			resourceSearchEnabled: this._options.resourceSearchEnabled,
		});
	}

	private async _waitForQuiescence(): Promise<void> {
		do {
			while (this._activeUpdates > 0) await new Promise<void>((resolve) => this._updatesIdle.add(resolve));
			await this._commitPromise;
			if (this._activeUpdates > 0) continue;
			await this._flushCommitClient();
		} while (this._activeUpdates > 0 || this._idleCommitTimer || this._requiredCommitTimer || this._commitPromise);
	}

	getSearchHealth(): SearchRuntimeHealth {
		const workspace = this._options.wm.maybeCurrent();
		if (!workspace) return { phase: "no-data" };

		const state = this._stateByWorkspace.get(workspace.path());
		if (!state) return { phase: "no-data" };

		return state.getSearchHealth(this._indexedCatalogNames(workspace));
	}

	async updateIndex({ force, catalogName }: UpdateIndexArgs): Promise<void> {
		const curWs = this._options.wm.current();
		await withWebIndex(async () => {
			const state = await this._getOrCreateState(curWs);
			const release = await state.lockIndexing();

			try {
				const requestedCatalogs = catalogName ? [BaseCatalog.parseName(catalogName).name] : undefined;
				const before = this._indexedCatalogNames(curWs);
				const beforeKey = await this._webSearchKey(state, before);
				const checkpoint = await this._webSearchCheckpoint(beforeKey, requestedCatalogs ?? before);
				const retrying =
					!force && checkpoint?.indexed ? checkpoint.retry.filter((name) => before.includes(name)) : [];
				if (!force && checkpoint?.indexed && !retrying.length) {
					await this._restoreSearchState(state, curWs, requestedCatalogs ?? before);
					return;
				}

				if (checkpoint?.dirty) await curWs.recoverCatalogEntries();
				const workspaceCatalogs = checkpoint?.dirty ? this._indexedCatalogNames(curWs) : before;
				const catalogNames = requestedCatalogs ?? (retrying.length ? retrying : workspaceCatalogs);
				const key = checkpoint?.dirty ? await this._webSearchKey(state, workspaceCatalogs) : beforeKey;
				if (checkpoint?.dirty) {
					await this._options.localClient.update({
						articles: [],
						filter: {
							metadata: andFilter<SearchArticleKey>([
								eqFilter(["wsPath"], state.path),
								notFilter(inFilter(["catalogId"], workspaceCatalogs)),
							]),
						},
					});
					// A scoped search can still depend on articles in another loaded catalog.
					await this._refreshLoaded(curWs, [...curWs.getAllCatalogs().keys()]);
				}
				// A tree scanned without some files is read again with the rest of the retry.
				await this._refreshLoaded(curWs, retrying);
				if (!catalogName) await this._purgeUnlistedOnce(state, curWs);
				await this._updateIndexImpl(state, curWs, catalogNames, !checkpoint && force !== true);
				if (key && checkpoint) {
					// A failed catalog keeps the others searchable, not itself.
					const confirmed = catalogNames.filter((name) => state.hasIndexedCatalog(name));
					const sameKey = key === beforeKey;
					const kept = sameKey ? checkpoint.catalogs.filter((name) => !catalogNames.includes(name)) : [];
					const coverage = [...new Set([...kept, ...confirmed])];
					const keptRetry = sameKey ? checkpoint.retry.filter((name) => !catalogNames.includes(name)) : [];
					await webCatalogsDb({
						kind: "search-saved",
						key,
						revision: checkpoint.revision,
						catalogs: coverage,
						complete: workspaceCatalogs.every((name) => coverage.includes(name)),
						catalogPaths: this._catalogPaths(curWs, coverage),
						retry: [...keptRetry, ...confirmed.filter((name) => !this._passComplete(state, curWs, name))],
					});
				}
			} finally {
				release();
			}
		});
	}

	private async _restoreSearchState(state: WorkspaceState, workspace: Workspace, names: string[]): Promise<void> {
		await names.forEachAsync(
			async (name) => {
				if (state.hasIndexedCatalog(name)) return;
				const catalog = await workspace.getContextlessCatalog(name);
				if (!catalog) return;
				state.startCatalogHealthcheck(name);
				this._updateKeyPhrases(state, state.path, catalog, getValidCatalogItems(catalog));
				state.markIndexedCatalog(name);
				state.bumpIndexVersion();
			},
			CATALOG_PARALLEL_LIMIT,
			true,
		);
	}

	async updateCatalog(catalogName: string, overridePath?: string, progressCallback?: ProgressCallback) {
		const ws = this._options.wm.current();
		const state = await this._getOrCreateState(ws);
		const catalog = await ws.getContextlessCatalog(BaseCatalog.parseName(catalogName).name);
		await this._actualizeCatalog(
			state,
			overridePath ?? state.path,
			ws.getFileProvider(),
			catalog,
			progressCallback,
		);
	}

	async *progress({ resourceFilter, signal }: ProgressArgs): SearcherProgressGenerator {
		if (signal?.aborted) {
			return;
		}

		const curWs = this._options.wm.current();
		const state = await this._getOrCreateState(curWs);
		const pm = state.getCombinedProgressManager(resourceFilter);
		if (!pm.hasProgresses()) {
			yield {
				type: "done",
			};

			return;
		}

		const notifier = new AsyncNotifier();

		let cur: InProgressItem | undefined = {
			type: "progress",
			progress: pm.getTotalProgress(),
		};

		const handler = (p: number) => {
			cur = { type: "progress", progress: p };
			notifier.notify();
		};

		pm.addProgressSubscriber(handler);

		try {
			while (pm.hasProgresses() || cur !== undefined) {
				if (signal?.aborted) {
					return;
				}

				if (cur !== undefined) {
					const oldCur = cur;
					cur = undefined;
					yield oldCur;
				} else {
					await notifier.waitNext(PROGRESS_UPDATE_TIMEOUT_MS);
				}
			}
		} finally {
			pm.removeProgressSubscriber(handler);
		}

		yield {
			type: "done",
		};
	}

	async searchBatch({ items, signal }: SearchBatchArgs): Promise<SearchResult[][]> {
		const curWs = this._options.wm.current();
		const wsPath = curWs.path();
		const state = await this._getOrCreateState(curWs);
		const searchable = await this.searchableWebCatalogs();
		if (searchable?.length === 0 || signal?.aborted) return items.map(() => []);

		const catalogs = new Map<string, ReadonlyCatalog>();
		const pathnamesByLogicPath = new Map<string, string>();
		const articlesByLogicPath = new Map<string, Article>();

		const getPathname = async (catalog: ReadonlyCatalog, item: Item) => {
			let pathname = pathnamesByLogicPath.get(item.logicPath);
			if (pathname === undefined) {
				pathname = await catalog.getPathname(item);
				pathnamesByLogicPath.set(item.logicPath, pathname);
			}

			return pathname;
		};

		const getCatalog = async (catalogName: string): Promise<ReadonlyCatalog> => {
			let catalog = catalogs.get(catalogName);
			if (catalog === undefined) {
				catalog = await curWs.getContextlessCatalog(catalogName);
				if (catalog != null) {
					catalogs.set(catalogName, catalog);
				}
			}

			return catalog;
		};

		const getArticle = async (catalog: ReadonlyCatalog, logicPath: string): Promise<Article> => {
			let article = articlesByLogicPath.get(logicPath);
			if (article === undefined) {
				article = catalog.findArticle(logicPath, []);
				articlesByLogicPath.set(logicPath, article);
			}

			return article;
		};

		const getBreadcrumbsFromClientResult = async (
			catalog: ReadonlyCatalog,
			breadcrumbs: ClientSearchResult["breadcrumbs"],
		): Promise<SearchArticleResult["breadcrumbs"]> => {
			const resBreadcrumbs: SearchArticleResult["breadcrumbs"] = [];
			for (const x of breadcrumbs) {
				if (x.article.metadata.type !== "article") continue;

				const article = await getArticle(catalog, x.article.metadata.logicPath);
				resBreadcrumbs.push({
					url: await getPathname(catalog, article),
					title: x.title,
				});
			}

			return resBreadcrumbs;
		};

		const getBreadcrumbs = async (
			catalog: ReadonlyCatalog,
			article: Article,
			lang: ArticleLanguage,
		): Promise<SearchArticleResult["breadcrumbs"]> => {
			const rootCategory = resolveRootCategory(catalog, catalog.props, lang === "none" ? undefined : lang);
			const breadcrumbs: SearchArticleResult["breadcrumbs"] = [];

			let parent = article.parent;
			while (parent && parent !== rootCategory) {
				breadcrumbs.unshift({
					url: await getPathname(catalog, parent),
					title: [{ type: "text", text: parent.getTitle() }],
				});

				parent = parent.parent;
			}

			return breadcrumbs;
		};

		const getArticleOtherFields = async (
			catalog: ReadonlyCatalog,
			article: Article,
		): Promise<Pick<SearchArticleResult, "url" | "properties">> => {
			return {
				url: await getPathname(catalog, article),
				properties: normalizeArticleProperties(
					article.props.properties ?? [],
					normalizeCatalogProperties(catalog.props.properties ?? []),
				),
			};
		};

		const searchRes = await this._options.localClient.searchBatch({
			signal,
			items: items.map((x) => {
				const metadataFilters: Filter<SearchArticleKey>[] = [eqFilter(["wsPath"], wsPath)];
				if (searchable) metadataFilters.push(inFilter(["catalogId"], searchable));

				if (x.articleRefPaths || x.catalogNames) {
					const filters: Filter<SearchArticleKey>[] = [];
					if (x.catalogNames)
						filters.push(
							andFilter<SearchArticleKey>([
								eqFilter(["type"], "catalog"),
								inFilter(["catalogId"], x.catalogNames),
							]),
						);
					if (x.articleRefPaths) filters.push(inFilter(["refPath"], x.articleRefPaths));
					metadataFilters.push(orFilter(filters));
				}

				if (x.articlesLanguage) {
					metadataFilters.push(eqFilter(["lang"], x.articlesLanguage));
				}

				if (x.propertyFilter) {
					metadataFilters.push(convertPropertyFilter(x.propertyFilter));
				}

				const resourceFilter: ResourceFilter = !state.resourceSearchEnabled ? "without" : x.resourceFilter;
				if (resourceFilter && resourceFilter !== "with") {
					let filter: Filter<SearchArticleKey> = eqFilter(["type"], "file");

					if (resourceFilter === "without") {
						filter = notFilter(filter);
					}

					metadataFilters.push(filter);
				}

				return {
					query: x.query,
					filter: {
						metadata: andFilter(metadataFilters),
					},
				};
			}),
		});

		// To prevent unnecessary execution of keyPhraseSearcher
		if (signal?.aborted) return items.map(() => []);

		const keyPhraseRes = items.map((x) => {
			if (!x.query) {
				return [];
			}

			return state.keyPhraseSearcher.search(x.query, (item) => {
				if (item.wsPath !== wsPath) {
					return false;
				}

				if (searchable && !searchable.includes(item.catalog.name)) {
					return false;
				}

				if (x.articleRefPaths && !x.articleRefPaths.has(item.article.ref.path.value)) {
					return false;
				}

				return true;
			});
		});

		const res: SearchResult[][] = [];
		const maxSearchResult = 50;

		for (let si = 0; si < searchRes.length; si++) {
			if (signal?.aborted) break;

			const searchBatch = items[si].query
				? searchRes[si]
						.map((result) =>
							filterSearchResultByView(
								result,
								items[si].catalogViews?.[result.article.metadata.catalogId],
							),
						)
						.filter((result) => result !== undefined)
				: searchRes[si];
			const recommendations = new Map<string, SearchArticleResult | undefined>(
				keyPhraseRes[si].map((x) => [x.article.ref.path.value, undefined]),
			);
			const catalogs: SearchResult[] = [];
			const batch: SearchResult[] = [];
			for (let i = 0; i < searchBatch.length; i++) {
				const item = searchBatch[i];

				const catalog = await getCatalog(item.article.metadata.catalogId);
				if (catalog == null) continue;

				const catalogTitle = catalog.props.title ?? catalog.name;
				const catalogPathname = await catalog.getPathname();
				if (item.article.metadata.type === "catalog") {
					catalogs.push({
						type: "catalog",
						catalogName: item.article.metadata.catalogId,
						url: catalogPathname,
						title: item.title,
					});
				} else if (item.article.metadata.type === "article") {
					if (i + 1 > maxSearchResult) {
						continue;
					}

					const article = await getArticle(catalog, item.article.metadata.logicPath);
					if (article == null) continue;

					const refPath = item.article.metadata.refPath;
					const isRecommended = recommendations.has(refPath);

					const resItem: SearchArticleResult = {
						type: "article",
						refPath,
						isRecommended,
						catalog: {
							name: item.article.metadata.catalogId,
							title: catalogTitle,
							url: catalogPathname,
						},
						...(await getArticleOtherFields(catalog, article)),
						breadcrumbs: await getBreadcrumbsFromClientResult(catalog, item.breadcrumbs),
						title: item.title,
						items: processArticleItems(item.items),
					};

					if (isRecommended) {
						recommendations.set(refPath, resItem);
					} else {
						batch.push(resItem);
					}
				}
			}

			const rankedRecommendations = await keyPhraseRes[si].mapAsync<SearchArticleResult>(async (x) => {
				const fullTextMatch = recommendations.get(x.article.ref.path.value);
				if (fullTextMatch) return fullTextMatch;
				const catalogTitle = x.catalog.props.title ?? x.catalog.name;
				const catalogPathname = await x.catalog.getPathname();
				return {
					type: "article",
					isRecommended: true,
					refPath: x.article.ref.path.value,
					catalog: {
						name: x.catalog.name,
						title: catalogTitle,
						url: catalogPathname,
					},
					items: [],
					title: [
						{
							type: "text",
							text: x.article.getTitle(),
						},
					],
					...(await getArticleOtherFields(x.catalog, x.article)),
					breadcrumbs: await getBreadcrumbs(
						x.catalog,
						x.article,
						getLang(x.article.logicPath, x.catalog.props.language, x.catalog.props.supportedLanguages),
					),
				};
			});

			res.push([...rankedRecommendations, ...catalogs, ...batch]);
		}

		return res;
	}

	async terminate(): Promise<void> {
		try {
			// Finish the current save before flushing changes it may not include.
			await this._commitPromise;
			await this._flushCommitClient();
		} finally {
			this._cancelCommitTimers();
			await this._options.localClient.terminate();
			await this._options.sap.terminate();
		}
	}

	/** Git reports paths inside the repository, everything else inside the workspace, as dependencies are. */
	private _onCatalogFilesUpdated({ catalog, items, versions }: CatalogFilesUpdated): Promise<void> {
		const paths = items.map(({ ref }) => (versions ? catalog.getItemRefPath(ref.path) : ref.path).value);
		return this._onCatalogChange(catalog, paths);
	}

	/** Catalogs whose entries read the changed files are checked again after it; any of its files, if none are named. */
	private async _onCatalogChange(catalog: ReadonlyCatalog, paths: string[]): Promise<void> {
		const ws = this._options.wm.current();
		const state = await this._getOrCreateState(ws);
		await this._refreshCatalog(ws, state, catalog);
		await this._refreshReaders(ws, state, catalog.basePath.value, paths, catalog.name);
	}

	/** A catalog loaded or reloaded. Reloads that change files tell of them on their own. */
	private async _onCatalogAdd(catalog: ReadonlyCatalog): Promise<void> {
		const ws = this._options.wm.current();
		await this._refreshCatalog(ws, await this._getOrCreateState(ws), catalog);
	}

	/** Files changed outside the app, diagrams among them: the catalogs whose entries read them are checked again. */
	private async _onFsChange(catalogName: string, events: FsEventDto[]): Promise<void> {
		const ws = this._options.wm.current();
		const folder = ws.getAllCatalogs().get(catalogName)?.basePath.value;
		if (folder === undefined) return;
		const unnamed = events.some(({ kind }) => kind.type === "rescan");
		const paths = events.flatMap(({ relPath, kind }) =>
			kind.type === "renamed" ? [relPath, kind.from] : [relPath],
		);
		await this._refreshReaders(ws, await this._getOrCreateState(ws), folder, unnamed ? [] : paths);
	}

	/** Catalogs whose entries read one of `paths`, or anything in `folder` when no paths are known. */
	private async _refreshReaders(
		ws: Workspace,
		state: WorkspaceState,
		folder: string,
		paths: string[],
		except?: string,
	): Promise<void> {
		for (const name of await this._options.caches.catalogsReading(state.path, paths, folder)) {
			const reader = name === except ? undefined : await ws.getContextlessCatalog(name);
			if (reader) await this._refreshCatalog(ws, state, reader);
		}
	}

	private async _refreshCatalog(ws: Workspace, state: WorkspaceState, catalog: ReadonlyCatalog): Promise<void> {
		if (this._options.immediateIndexing) {
			const firstBuild = !(await this._options.builtCatalogs.has(ws.path(), catalog.name));
			const { progress: pm, resourceProgress: rpm } = state.progressManagers(firstBuild);
			const prid = pm.addProgress();
			const rprid = rpm.addProgress();
			try {
				const pc = pm.getProgressCallback(prid);
				const rpc = rpm.getProgressCallback(rprid);
				await this._actualizeCatalog(state, state.path, ws.getFileProvider(), catalog, pc, rpc);
			} finally {
				pm.doneProgress(prid);
				rpm.doneProgress(rprid);
			}
		} else {
			state.resetIndexedCatalog(catalog.name);
		}
	}

	private async _onCatalogRemove(catalogName: string): Promise<void> {
		const ws = this._options.wm.current();
		await withWebIndex(async () => {
			const state = await this._getOrCreateState(ws);
			const release = await state.lockIndexing();
			try {
				await this._removeCatalogFromIndex(state, catalogName);
				// The removal leaves the web's index unconfirmed at the same revision: the next search recovers it.
				this._recoveredAt.delete(state.path);
			} finally {
				release();
			}
		});
	}

	/** The caller holds the indexing lock or the catalog's own one. */
	private async _removeCatalogFromIndex(state: WorkspaceState, catalogName: string, dropCache = true): Promise<void> {
		this._beginUpdate();
		try {
			await this._updateBothClients([], {
				metadata: eqFilter(["catalogId"], catalogName),
			});
		} finally {
			this._endUpdate();
		}
		state.keyPhraseSearcher.removeCatalog(catalogName);
		state.resetIndexedCatalog(catalogName);
		state.removeCatalogHealthcheck(catalogName);
		await this._options.builtCatalogs.unmark(state.path, catalogName);
		if (dropCache)
			await this._options.caches
				.drop(state.path, catalogName)
				.catch((error) => addEvent("cache-drop-failed", Level.Important, { error: String(error) }));
		state.bumpIndexVersion();
	}

	private async _purgeUnlistedOnce(state: WorkspaceState, workspace: Workspace): Promise<void> {
		for (const catalog of workspace.getAllCatalogs().values())
			if (!isCatalogListed(catalog)) await this._purgeUnlisted(state, workspace.path(), catalog.name);
	}

	/** An index built before a catalog was hidden still holds its articles; once is enough until it is indexed again. */
	private async _purgeUnlisted(state: WorkspaceState, wsPath: WorkspacePath, catalogName: string): Promise<void> {
		const key = `${wsPath}\n${catalogName}`;
		if (this._purgedUnlisted.has(key)) return;
		await this._removeCatalogFromIndex(state, catalogName, false);
		this._purgedUnlisted.add(key);
	}

	private async _updateIndexImpl(
		state: WorkspaceState,
		ws: Workspace,
		catalogNames: string[],
		checkIndexed: boolean,
	): Promise<void> {
		const indexingCatalogNames =
			checkIndexed === true ? catalogNames.filter((x) => !state.hasIndexedCatalog(x)) : catalogNames;

		const firstBuild: string[] = [];
		const refresh: string[] = [];
		for (const name of indexingCatalogNames) {
			((await this._options.builtCatalogs.has(state.path, name)) ? refresh : firstBuild).push(name);
		}

		await Promise.all([
			this._actualizeCatalogs(state, ws, firstBuild, state.progressManagers(true)),
			this._actualizeCatalogs(state, ws, refresh, state.progressManagers(false)),
		]);
	}

	private async _actualizeCatalogs(
		state: WorkspaceState,
		ws: Workspace,
		catalogNames: string[],
		{ progress: pm, resourceProgress: rpm }: IndexingProgress,
	): Promise<void> {
		if (catalogNames.length === 0) {
			return;
		}

		const prid = pm.addProgress();
		const rprid = rpm.addProgress();

		try {
			const pc = pm.getProgressCallback(prid);
			const rpc = rpm.getProgressCallback(rprid);

			const aggProgress = new AggregateProgress({
				progress: {
					count: catalogNames.length,
				},
				onChange: (p) => {
					pc(p);
				},
			});

			const resourceAggProgress = new AggregateProgress({
				progress: {
					count: catalogNames.length,
				},
				onChange: (p) => {
					rpc(p);
				},
			});

			await catalogNames.forEachAsync(
				async (catalogName, i) => {
					const catalog = await ws.getContextlessCatalog(catalogName);
					await this._actualizeCatalog(
						state,
						state.path,
						ws.getFileProvider(),
						catalog,
						aggProgress.getProgressCallback(i),
						resourceAggProgress.getProgressCallback(i),
					);
				},
				CATALOG_PARALLEL_LIMIT,
				true,
			);
		} finally {
			pm.doneProgress(prid);
			rpm.doneProgress(rprid);
		}
	}

	private async _actualizeCatalog(
		state: WorkspaceState,
		wsPath: WorkspacePath,
		fp: FileProvider,
		catalog?: ReadonlyCatalog,
		progressCallback?: ProgressCallback,
		resourceProgressCallback?: ProgressCallback,
	): Promise<void> {
		if (!catalog) {
			progressCallback?.(1);
			resourceProgressCallback?.(1);
			return;
		}

		const release = await state.startCatalogIndexing(catalog.name);
		if (!release) return;
		if (!isCatalogListed(catalog)) {
			try {
				await this._purgeUnlisted(state, wsPath, catalog.name);
			} finally {
				release();
				progressCallback?.(1);
				resourceProgressCallback?.(1);
			}
			return;
		}
		this._purgedUnlisted.delete(`${wsPath}\n${catalog.name}`);
		state.startCatalogHealthcheck(catalog.name);
		const changesAtStart = state.catalogChanges(catalog.name);

		this._beginUpdate();
		try {
			const complete = await traced("search-catalog-actualize", () =>
				this._actualizeCatalogImpl(state, wsPath, fp, catalog, progressCallback, resourceProgressCallback),
			);
			const pass = `${wsPath}\n${catalog.name}`;
			if (complete && catalog.deref.scan.complete) this._incompletePasses.delete(pass);
			else this._incompletePasses.add(pass);
			// A change that landed during the pass may have come after the pass read it: the next pass takes it.
			state.markIndexedCatalog(catalog.name, changesAtStart);
			this._options.builtCatalogs.mark(wsPath, catalog.name);
			state.bumpIndexVersion();
		} catch (error) {
			state.markCatalogIndexingFailed(catalog.name);
			throw error;
		} finally {
			this._endUpdate();
			release();
		}
	}

	private async _actualizeCatalogImpl(
		state: WorkspaceState,
		wsPath: WorkspacePath,
		fp: FileProvider,
		catalog?: ReadonlyCatalog,
		progressCallback?: ProgressCallback,
		resourceProgressCallback?: ProgressCallback,
	): Promise<boolean> {
		const catalogArticles = getValidCatalogItems(catalog);

		// Recommendations come from the key phrases: they answer before the full-text pass ends.
		this._updateKeyPhrases(state, wsPath, catalog, catalogArticles);
		state.bumpIndexVersion();

		const aggProgress = new AggregateProgress({
			progress: {
				weights: [5, 95],
			},
			onChange: (p) => progressCallback?.(p),
		});

		await this._updateCatalogSearchArticles(catalog, wsPath, aggProgress.getProgressCallback(0));
		aggProgress.setProgress(0, 1);

		const { incomplete } = await this._updateSearchArticles(
			state,
			fp,
			catalog,
			wsPath,
			catalogArticles,
			aggProgress.getProgressCallback(1),
			resourceProgressCallback,
		);
		aggProgress.setProgress(1, 1);

		return !incomplete;
	}

	private _updateKeyPhrases(
		state: WorkspaceState,
		wsPath: WorkspacePath,
		catalog: ReadonlyCatalog,
		catalogArticles: Article[],
	) {
		const currentArticleIds = new Set(catalogArticles.map((x) => getArticleId(wsPath, x.logicPath)));
		state.keyPhraseSearcher.removeArticlesNotIn(catalog.name, currentArticleIds);
		catalogArticles.forEach((x) =>
			state.keyPhraseSearcher.updateArticle({
				id: getArticleId(wsPath, x.logicPath),
				wsPath,
				article: x,
				catalog,
			}),
		);
	}

	private async _updateCatalogSearchArticles(
		catalog: ReadonlyCatalog,
		wsPath: WorkspacePath,
		progressCallback?: ProgressCallback,
	) {
		const searchArticles: ModulithArticle<SearchArticleCatalogMetadata, SearchArticleItemMetadata>[] = [];

		if (catalog.props.title) {
			const lang = catalog.props.language ?? "none";
			const id = getCatalogId(wsPath, catalog.name, lang);
			const title = catalog.props.title;
			searchArticles.push({
				id,
				title,
				children: [],
				items: new ArticleItemCollector<SearchArticleItemMetadata>(id, title).finish(),
				metadata: {
					type: "catalog",
					wsPath,
					catalogId: catalog.name,
					lang,
				},
			});
		}

		progressCallback?.(0.2);
		if (catalog.props.supportedLanguages?.length) {
			const rootCategoryPath = catalog.getRootCategoryPath();

			for (const supLang of catalog.props.supportedLanguages) {
				if (supLang === catalog.props.language) continue;

				const path = rootCategoryPath.join(new Path(supLang), new Path(CATEGORY_ROOT_FILENAME));

				const langCategory = catalog.findItemByItemPath(path);
				if (!langCategory?.props.title) continue;
				const id = getCatalogId(wsPath, catalog.name, supLang);
				const title = langCategory.props.title;
				searchArticles.push({
					id,
					title,
					children: [],
					items: new ArticleItemCollector<SearchArticleItemMetadata>(id, title).finish(),
					metadata: {
						type: "catalog",
						wsPath,
						catalogId: catalog.name,
						lang: supLang,
					},
				});
			}
		}

		progressCallback?.(0.5);
		await this._options.localClient.update({
			articles: searchArticles,
			filter: {
				metadata: andFilter<SearchArticleKey>([
					eqFilter(["wsPath"], wsPath),
					eqFilter(["catalogId"], catalog.name),
					eqFilter(["type"], "catalog"),
				]),
			},
		});

		progressCallback?.(1);
		this._debounceCommitClient();
	}

	private async _parseCatalogArticles(
		state: WorkspaceState,
		fp: FileProvider,
		catalog: ReadonlyCatalog,
		wsPath: WorkspacePath,
		catalogArticles: Article[],
		options: {
			workspace: Workspace;
			progressCallback?: ProgressCallback;
			requireFragmentDiagnostics?: boolean;
			verifyHits?: boolean;
			purpose?: "material-usages";
			onParsed?: ParseCache["onParsed"];
		},
	) {
		const withRemote = Boolean(this._options.remoteClient);
		const language = resolveLanguage();
		const recipe = await this._recipe(state, language);
		let currentLease: CatalogCacheLease | undefined = await this._options.caches.acquire(
			wsPath,
			catalog.name,
			recipe,
		);
		let completed = false;
		try {
			let cache = currentLease.cache;
			const check = new DependencyCheck(workspaceDependencies(snapshotOf(options.workspace)));
			const indexed =
				options.purpose === "material-usages"
					? undefined
					: await this._indexedItemsHashes(wsPath, catalogArticles);
			const parse = async (fromScratch: boolean, articles: Article[], progress?: ProgressCallback) => {
				const articleIds = articles.map((article) => getArticleId(wsPath, article.logicPath));
				const parseCache: ParseCache = {
					entries: cache,
					check,
					language,
					watchdogChecks:
						options.verifyHits === false ? () => false : this._hitsWatchdogChecks(cache, articleIds),
					stale: [],
					fromScratch,
					indexed,
					purpose: options.purpose,
					onParsed: options.onParsed,
				};
				const parsed = await this._options.sap.getSearchArticles(
					wsPath,
					fp,
					catalog,
					articles,
					state.resourceSearchEnabled,
					withRemote,
					progress,
					parseCache,
				);
				if (parseCache.stale.length)
					addEvent("watchdog-stale", Level.Important, {
						catalog: catalog.name,
						articles: parseCache.stale.join("\n"),
					});
				return { ...parsed, cache, check, stale: parseCache.stale };
			};
			let parsed = await parse(false, catalogArticles, options.progressCallback);
			if (parsed.stale.length)
				this._options.reportWatchdog?.(
					catalog.name,
					parsed.stale.map((id) => id.slice(getArticleId(wsPath, "").length)),
				);
			// A sample that caught a stale entry speaks for the hits nobody checked, in every catalog: a parser changed
			// without a new recipe leaves them all wrong. The caches go, and this catalog is parsed anew, from scratch, the
			// memory the stale entry may have come from left out. The bar waits where it is meanwhile.
			if (parsed.stale.length && (this._options.parseCacheWatchdog?.share ?? 0) < 1) {
				const previousLease = currentLease;
				currentLease = undefined;
				await previousLease.release().catch(() => {});
				await this._options.caches
					.dropAll()
					.catch((error) => addEvent("cache-drop-failed", Level.Important, { error: String(error) }));
				currentLease = await this._options.caches.acquire(wsPath, catalog.name, recipe);
				cache = currentLease.cache;
				parsed = await parse(true, catalogArticles);
			} else if (options.requireFragmentDiagnostics) {
				const entries = cache.entries();
				const legacy = catalogArticles.filter((article) => {
					const entry = entries.get(getArticleId(wsPath, article.logicPath));
					return (
						entry && (entry.value.fragmentErrors === undefined || entry.value.materialChains === undefined)
					);
				});
				if (legacy.length) await parse(true, legacy);
			}
			const activeLease = currentLease;
			completed = true;
			return { ...parsed, release: activeLease.release };
		} finally {
			if (!completed) await currentLease?.release();
		}
	}

	private async _updateSearchArticles(
		state: WorkspaceState,
		fp: FileProvider,
		catalog: ReadonlyCatalog,
		wsPath: WorkspacePath,
		catalogArticles: Article[],
		progressCallback?: ProgressCallback,
		resourceProgressCallback?: ProgressCallback,
	) {
		const aggProgress = new AggregateProgress({
			progress: {
				weights: [60, 40],
			},
			onChange: (p) => progressCallback?.(p),
		});

		const { searchArticles, resourcesInfo, remoteSearchArticles, cache, incomplete, release } =
			await this._parseCatalogArticles(state, fp, catalog, wsPath, catalogArticles, {
				workspace: this._options.wm.current(),
				progressCallback: aggProgress.getProgressCallback(0),
			});
		try {
			aggProgress.setProgress(0, 1);
			cache.retain(new Set(catalogArticles.map((article) => getArticleId(wsPath, article.logicPath))));
			await this._options.caches
				.save(wsPath, catalog.name)
				.catch((error) => addEvent("cache-save-failed", Level.Important, { error: String(error) }));

			const updateResourceArticlesPromise = state.resourceSearchEnabled
				? this._updateResourceSearchArticles(state, wsPath, catalog, resourcesInfo, resourceProgressCallback)
				: Promise.resolve();
			const settledResourceArticles = updateResourceArticlesPromise.then(
				() => ({ failed: false }) as const,
				(error) => ({ failed: true, error }) as const,
			);

			const filter: SearchArticleFilter = {
				metadata: andFilter<SearchArticleKey>([
					eqFilter(["wsPath"], wsPath),
					eqFilter(["catalogId"], catalog.name),
					eqFilter(["type"], "article"),
				]),
			};

			await this._updateBothClients(
				searchArticles,
				filter,
				remoteSearchArticles,
				aggProgress.getProgressCallback(1),
			);
			aggProgress.setProgress(1, 1);
			this._debounceCommitClient();

			// Remove files from index whose articles are not in catalog
			const currentArticleIds = new Set<string>();
			catalogArticles.forEach((a) => currentArticleIds.add(getArticleId(wsPath, a.logicPath)));
			await this._options.localClient.update({
				articles: [],
				filter: {
					metadata: andFilter<SearchArticleKey>([
						eqFilter(["wsPath"], wsPath),
						eqFilter(["catalogId"], catalog.name),
						eqFilter(["type"], "file"),
						notFilter(inFilter(["articleId"], currentArticleIds)),
					]),
				},
			});

			const resourceResult = await settledResourceArticles;
			if (resourceResult.failed) throw resourceResult.error;
			return { incomplete };
		} finally {
			await release().catch((error) => addEvent("cache-save-failed", Level.Important, { error: String(error) }));
		}
	}

	/** The items hash the index holds each of the articles' chunks under; none for an article it does not hold. */
	private async _indexedItemsHashes(wsPath: WorkspacePath, articles: Article[]): Promise<Map<string, string>> {
		const ids = articles.map((article) => getArticleId(wsPath, article.logicPath));
		const hashes = await this._options.localClient.getItemsHashes(ids);
		return new Map(ids.flatMap((id, i) => (hashes[i] ? [[id, hashes[i]] as const] : [])));
	}

	private async _updateResourceSearchArticles(
		state: WorkspaceState,
		wsPath: WorkspacePath,
		catalog: ReadonlyCatalog,
		resourceInfos: ResourcesInfo[],
		progressCallback?: ProgressCallback,
	) {
		if (resourceInfos.length === 0) {
			progressCallback?.(1);
			return;
		}

		const release = await state.lockResourceIndexing(catalog.name);
		try {
			await this._updateResourceSearchArticlesImpl(state, wsPath, catalog, resourceInfos, progressCallback);
		} finally {
			release();
		}
	}

	private async _updateResourceSearchArticlesImpl(
		state: WorkspaceState,
		wsPath: WorkspacePath,
		catalog: ReadonlyCatalog,
		resourceInfos: ResourcesInfo[],
		progressCallback?: ProgressCallback,
	) {
		const aggProgress = new AggregateProgress({
			progress: {
				count: resourceInfos.length,
			},
			onChange: (p) => progressCallback?.(p),
		});

		const articlePayloads = await this._options.localClient
			.getArticlePayloads<SearchArticleFileMetadata>({
				items: resourceInfos.map((x) => ({
					filter: {
						metadata: andFilter<SearchArticleKey>([
							eqFilter(["wsPath"], wsPath),
							eqFilter(["catalogId"], catalog.name),
							eqFilter(["type"], "file"),
							eqFilter(["articleId"], getArticleId(wsPath, x.article.logicPath)),
						]),
					},
				})),
			})
			.then((x) => x.articles);

		let bufferSize = 0;
		let bufferChars = 0;
		let articleIdBuffer = new Set<string>();
		const articleBuffer: ModulithArticle<SearchArticleFileMetadata, SearchArticleItemMetadata>[] = [];
		let unchangedResourcesBuffer = new Set<string>();
		const pdfs = new PdfIndexPass();

		// The buffer is taken at once, so the parses that finish meanwhile start the next update.
		let written: Promise<void> = Promise.resolve();
		const flushBuffer = (progressCallback?: ProgressCallback) => {
			if (bufferSize === 0) return written;
			const articles = [...articleBuffer];
			const articleIds = articleIdBuffer;
			const unchanged = unchangedResourcesBuffer;

			bufferSize = 0;
			bufferChars = 0;
			articleBuffer.length = 0;
			articleIdBuffer = new Set<string>();
			unchangedResourcesBuffer = new Set<string>();

			written = written.then(async () => {
				await this._options.localClient.update({
					articles,
					filter: {
						metadata: andFilter<SearchArticleKey>([
							eqFilter(["wsPath"], wsPath),
							eqFilter(["catalogId"], catalog.name),
							eqFilter(["type"], "file"),
							inFilter(["articleId"], articleIds),
							notFilter(inFilter(["id"], unchanged)),
						]),
					},
					progressCallback,
				});
				this._debounceCommitClient();
			});
			return written;
		};

		await resourceInfos.forEachAsync(
			async (x, i) => {
				const resAggProgress = new AggregateProgress({
					progress: {
						weights: [50, 50],
					},
					onChange: (p) => aggProgress.setProgress(i, p),
				});

				const articleId = getArticleId(wsPath, x.article.logicPath);

				const payloads = articlePayloads[i];
				await written;
				const { searchArticles, unchangedResources } = await this._options.sap.parseResourceArticles(
					x.resources,
					x.resourceManager,
					x.fp,
					wsPath,
					x.article,
					catalog,
					x.properties,
					payloads,
					state.resourceParsingLock,
					resAggProgress.getProgressCallback(0),
					pdfs,
				);
				resAggProgress.setProgress(0, 1);

				bufferSize++;
				bufferChars += searchArticles.reduce((sum, article) => sum + textCharsOf(article), 0);
				articleIdBuffer.add(articleId);
				articleBuffer.push(...searchArticles);
				unchangedResources.forEach((x) => unchangedResourcesBuffer.add(x));

				if (bufferSize >= RESOURCE_ARTICLES_UPDATE_BUFFER_SIZE || bufferChars >= RESOURCE_UPDATE_BUFFER_CHARS) {
					await flushBuffer(resAggProgress.getProgressCallback(1));
				}

				resAggProgress.setProgress(1, 1);
			},
			20,
			true,
		);

		if (bufferSize > 0) {
			await flushBuffer();
		}

		progressCallback?.(1);
	}

	private async _updateBothClients(
		articles: SearchArticle[],
		filter: SearchArticleFilter,
		remoteArticles?: RemoteSearchArticle[],
		progressCallback?: ProgressCallback,
	) {
		const aggProgress = new AggregateProgress({
			progress: {
				weights: this._options.remoteClient ? [50, 50] : [100],
			},
			onChange: (p) => progressCallback?.(p),
		});

		const [localResult, remoteResult] = await Promise.allSettled([
			this._options.localClient.update({
				articles,
				filter,
				progressCallback: aggProgress.getProgressCallback(0),
			}),
			this._options.remoteClient?.update({
				articles: remoteArticles ?? [],
				filter,
				progressCallback: aggProgress.getProgressCallback(1),
				throwOnError: this._options.failOnRemoteError,
			}),
		]);

		aggProgress.setProgress(0, 1);
		if (this._options.remoteClient) aggProgress.setProgress(1, 1);
		if (localResult.status === "rejected") throw localResult.reason;
		if (this._options.failOnRemoteError && remoteResult.status === "rejected") throw remoteResult.reason;
	}

	private _beginUpdate(): void {
		this._activeUpdates++;
		this._cancelIdleCommit();
	}

	private _endUpdate(): void {
		if (--this._activeUpdates === 0) {
			this._debounceCommitClient();
			for (const resolve of this._updatesIdle) resolve();
			this._updatesIdle.clear();
		}
	}

	/**
	 * The hits of a catalog's pass checked against a parse from scratch: the share of the cached articles, taken at
	 * random up front and held within the limits, so a small catalog is checked too and a large one stays cheap.
	 */
	private _hitsWatchdogChecks(cache: CatalogCache, articleIds: string[]): (id: string) => boolean {
		const watchdog = this._options.parseCacheWatchdog;
		if (!watchdog || watchdog.share <= 0) return () => false;
		const cached = articleIds.filter((id) => cache.dependenciesOf(id));
		const wanted = Math.round(Math.min(watchdog.share, 1) * cached.length);
		const count = Math.min(cached.length, watchdog.max, Math.max(watchdog.min, wanted));
		const picked = new Set(randomPick(cached, count));
		return (id) => picked.has(id);
	}

	private _debounceCommitClient() {
		// Armed once the commit in progress ends: it may not hold this change
		if (this._commitPromise) {
			this._needCommitAfterCurrent = true;
			return;
		}

		// Only arm idle debounce when no updates are in progress
		if (this._activeUpdates === 0) {
			this._cancelIdleCommit();
			this._idleCommitTimer = setTimeout(() => {
				this._idleCommitTimer = undefined;
				void this._flushCommitClient();
			}, COMMIT_DEBOUNCE_TIME_MS);
		}

		// Periodic commit while updates keep coming, so that a reload mid-indexing keeps what is done.
		// Its own timer: the shared debounceFunction cancels a timer armed again during the commit it started
		this._requiredCommitTimer ??= setTimeout(
			() => {
				this._requiredCommitTimer = undefined;
				void this._flushCommitClient();
			},
			Math.max(REQUIRED_COMMIT_DEBOUNCE_TIME_MS, this._lastCommitDurationMs * REQUIRED_COMMIT_DURATION_FACTOR),
		);
	}

	private _cancelIdleCommit(): void {
		clearTimeout(this._idleCommitTimer);
		this._idleCommitTimer = undefined;
	}

	private _cancelCommitTimers(): void {
		this._cancelIdleCommit();
		clearTimeout(this._requiredCommitTimer);
		this._requiredCommitTimer = undefined;
		this._needCommitAfterCurrent = false;
	}

	private _flushCommitClient(): Promise<void> {
		if (this._commitPromise) {
			this._needCommitAfterCurrent = true;
			return this._commitPromise;
		}

		this._cancelCommitTimers();

		this._commitPromise = Promise.resolve()
			.then(async () => {
				const saveBuiltCatalogs = this._options.builtCatalogs.prepareSave();
				await this._commitClient();
				await saveBuiltCatalogs();
			})
			.finally(() => {
				this._commitPromise = undefined;
				if (this._needCommitAfterCurrent) {
					this._needCommitAfterCurrent = false;
					this._debounceCommitClient();
				}
			});
		return this._commitPromise;
	}

	// Timed without the wait for attachments before it: a file takes up to a minute to parse whatever the index size
	private async _commitClient() {
		const start = Date.now();
		try {
			await this._options.localClient.commit();
		} finally {
			this._lastCommitDurationMs = Date.now() - start;
		}
	}

	private _recipe(state: WorkspaceState, language: UiLanguage): Promise<string> {
		return this._options.sap.recipe(state.resourceSearchEnabled, Boolean(this._options.remoteClient), language);
	}

	private async _getOrCreateState(ws: Workspace): Promise<WorkspaceState> {
		const wsPath = ws.path();
		let ex = this._stateByWorkspace.get(wsPath);
		if (ex === undefined) {
			ex = new WorkspaceState(wsPath, this._options.resourceSearchEnabled);
			this._stateByWorkspace.set(wsPath, ex);
		}

		return ex;
	}

	private async _readAllCatalogs() {
		const workspace = this._options.wm.current();
		const state = await this._getOrCreateState(workspace);
		const release = await state.lockIndexing();
		try {
			// A failed purge is recorded by `traced` and leaves the catalogs to preload.
			await traced("search-unlisted-purge", () => this._purgeUnlistedOnce(state, workspace)).catch(() => {});
		} finally {
			release();
		}
		const catalogNames = this._indexedCatalogNames(workspace);
		await catalogNames.mapAsync((x) => this._options.wm.current().getContextlessCatalog(x));
	}

	private _indexedCatalogNames(workspace: Workspace): string[] {
		return Array.from(workspace.getAllCatalogs().values())
			.filter(isCatalogListed)
			.map((catalog) => catalog.name);
	}

	/**
	 * The catalogs the web's index answers for as their files are now; `undefined` where it answers for all of them.
	 * A pass that left some unconfirmed is not repeated until another write.
	 */
	async searchableWebCatalogs(): Promise<string[] | undefined> {
		const workspace = this._options.wm.current();
		if (!isWebWorkspacePath(workspace.path())) return;

		const state = await this._getOrCreateState(workspace);
		const checkpoint = async () => {
			const catalogs = this._indexedCatalogNames(workspace);
			const key = await this._webSearchKey(state, catalogs);
			const at = await this._webSearchCheckpoint(key, catalogs);
			return at && { ...at, key };
		};
		const before = await checkpoint();
		if (!before) return;
		if (before.indexed) {
			await this._refreshTreesOlderThan(workspace, before.revision);
			// What a pass could not read is read again behind the search, not in its way.
			if (before.retry.length)
				this._recoverWeb(state.path, before, checkpoint).catch((error) =>
					addEvent("search-retry-failed", Level.Important, { error: String(error) }),
				);
			return;
		}
		await this._recoverWeb(state.path, before, checkpoint);
		const after = await checkpoint();
		if (!after || after.indexed) return;
		// Writes that kept landing left the passes unconfirmed, not the catalogs unindexed: their own passes follow.
		return after.revision === before.revision ? after.catalogs : undefined;
	}

	/**
	 * One recovery a workspace at a time: a search that comes during one waits for it. A write that lands during the
	 * pass leaves its revision unconfirmed, so the pass is repeated; a pass that settled is not, until another write.
	 */
	private _recoverWeb(
		wsPath: string,
		{ key, revision, confirmedForKey }: { key: string; revision: number; confirmedForKey: boolean },
		checkpoint: () => Promise<{ key: string; revision: number; indexed: boolean } | undefined>,
	): Promise<void> {
		const running = this._recovering.get(wsPath);
		if (running) return running;
		// One row holds the confirmation for every workspace and tab: a pass this one settled may have been overwritten.
		const settled = this._recoveredAt.get(wsPath);
		if (confirmedForKey && settled?.key === key && settled.revision === revision) return Promise.resolve();

		const recovery = (async () => {
			let at = { key, revision };
			for (let attempt = 0; attempt < WEB_RECOVERY_ATTEMPTS; attempt++) {
				await this.updateIndex({});
				const now = await checkpoint();
				if (!now || now.indexed || (now.key === at.key && now.revision === at.revision)) break;
				at = { key: now.key, revision: now.revision };
			}
			this._recoveredAt.set(wsPath, at);
		})().finally(() => this._recovering.delete(wsPath));
		this._recovering.set(wsPath, recovery);
		return recovery;
	}

	private _passComplete(state: WorkspaceState, workspace: Workspace, name: string): boolean {
		const loaded = workspace.getAllCatalogs().get(name)?.upgrade("catalog");
		return !this._incompletePasses.has(`${state.path}\n${name}`) && loaded?.scan.complete !== false;
	}

	private _catalogPaths(workspace: Workspace, names: string[]): Record<string, string> {
		const root = new Path(workspace.path());
		return Object.fromEntries(
			names.flatMap((name) => {
				const entry = workspace.getAllCatalogs().get(name);
				return entry ? [[name, root.join(entry.basePath).value]] : [];
			}),
		);
	}

	private async _refreshLoaded(workspace: Workspace, names: string[]): Promise<void> {
		await names.forEachAsync(
			async (name) => {
				if (workspace.getAllCatalogs().get(name)?.upgrade("catalog")) await workspace.refreshCatalog(name);
			},
			CATALOG_PARALLEL_LIMIT,
			true,
		);
	}

	/**
	 * Another tab may have recovered writes this one never heard of: the catalogs are listed and their loaded trees
	 * read again, once a revision.
	 */
	private async _refreshTreesOlderThan(workspace: Workspace, revision: number): Promise<void> {
		if (this._treesCheckedAt.get(workspace.path()) === revision) return;
		this._treesCheckedAt.set(workspace.path(), revision);
		const stale = [...workspace.getAllCatalogs().entries()].filter(([, entry]) => {
			const read = entry.upgrade("catalog")?.scan.revision;
			return read !== undefined && read < revision;
		});
		if (!stale.length) return;
		await workspace.recoverCatalogEntries();
		await this._refreshLoaded(
			workspace,
			stale.map(([name]) => name),
		);
	}

	private async _webSearchKey(state: WorkspaceState, catalogs: string[]): Promise<string | undefined> {
		if (!isWebWorkspacePath(state.path)) return;
		return JSON.stringify([state.path, await this._recipe(state, resolveLanguage()), [...catalogs].sort()]);
	}

	private async _webSearchCheckpoint(key: string | undefined, catalogs: string[]) {
		if (!key) return;
		const persisted = await webCatalogsDb({ kind: "search-state", key, catalogs });
		return typeof persisted === "object" && "indexed" in persisted ? persisted : undefined;
	}
}

export interface SearchBatchArgs {
	items: {
		catalogViews?: Record<string, CatalogView>;
		query?: string;
		articleRefPaths?: Set<string>;
		catalogNames?: Set<string>;
		propertyFilter?: PropertyFilter;
		resourceFilter?: ResourceFilter;
		articlesLanguage?: ArticleLanguage;
	}[];
	signal?: AbortSignal;
}

export type SearchResult = SearchArticleResult | SearchCatalogResult;

export interface SearchArticleResult {
	type: "article";
	refPath: string;
	isRecommended: boolean;
	catalog: {
		name: string;
		title: string;
		url: string;
	};
	url: string;
	breadcrumbs: { title: SearchResultMarkItem[]; url: string }[];
	properties: PropertyValue[];
	title: SearchResultMarkItem[];
	items: SearchResultItem[];
}

export interface SearchCatalogResult {
	type: "catalog";
	catalogName: string;
	url: string;
	title: SearchResultMarkItem[];
}

export interface UpdateIndexArgs {
	force?: boolean;
	catalogName?: string;
}

function convertPropertyFilter(propertyFilter: PropertyFilter): Filter<SearchArticleKey> {
	const op = propertyFilter.op;
	switch (op) {
		case "eq": {
			return eqFilter(getPropertyKeyName(propertyFilter.key), propertyFilter.value);
		}
		case "contains": {
			return containsFilter(getPropertyKeyName(propertyFilter.key), propertyFilter.list);
		}
		case "isEmpty": {
			return isEmptyFilter(getPropertyKeyName(propertyFilter.key));
		}
		case "and": {
			return andFilter(propertyFilter.filters.map((x) => convertPropertyFilter(x)));
		}
		case "or": {
			return orFilter(propertyFilter.filters.map((x) => convertPropertyFilter(x)));
		}
		default:
			throw new Error(`Unexpected property filter operation ${op}`);
	}
}

function getPropertyKeyName(property: string): SearchArticleKey {
	return ["properties", property];
}

function processArticleItems(items: ClientSearchResultItem[]): SearchResultItem[] {
	items.forEach((x) => {
		const type = x.type;
		switch (type) {
			case "paragraph": {
				(x as SearchResultParagraphItem).searchText = collectText(x.items);
				x.items = trimAroundHighlights(x.items);
				break;
			}
			case "block": {
				processArticleItems(x.items);
				break;
			}
			case "diagram": {
				processArticleItems(x.items);
				break;
			}
			default:
				throw new Error(`Unexpected article item type ${type}`);
		}
	});

	return items as SearchResultItem[];
}

const textCharsOf = (article: { items?: { entries: { text: string }[] } }) =>
	article.items?.entries.reduce((sum, entry) => sum + entry.text.length, 0) ?? 0;
