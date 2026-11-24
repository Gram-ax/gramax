import { CATEGORY_ROOT_FILENAME } from "@app/config/const";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import { DependencyCheck } from "@core/ContentCache/ContentCache";
import { snapshotOf, workspaceFingerprints } from "@core/ContentCache/WorkspaceFingerprints";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import type { CatalogFilesUpdated } from "@core/FileStructue/Catalog/CatalogEvents";
import isCatalogListed from "@core/FileStructue/Catalog/isCatalogListed";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { Item } from "@core/FileStructue/Item/Item";
import { AsyncNotifier } from "@core/utils/AsyncNotifier";
import { resolveRootCategory } from "@ext/localization/core/catalogExt";
import { resolveLanguage } from "@ext/localization/core/model/Language";
import { addEvent, Level, traced } from "@ext/loggers/opentelemetry";
import type { PropertyValue } from "@ext/properties/models";
import {
	normalizeArticleProperties,
	normalizeCatalogProperties,
} from "@ext/serach/components/utils/normalizeProperties";
import type { BuiltCatalogs } from "@ext/serach/modulith/BuiltCatalogs";
import type { ParseCache, SearchCaches } from "@ext/serach/modulith/cache/SearchCaches";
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
import type {
	SearchResult as ClientSearchResult,
	SearchResultItem as ClientSearchResultItem,
	ModulithSearchClient,
} from "@ext/serach/modulith/search/ModulithSearchClient";
import type { RemoteModulithSearchClient } from "@ext/serach/modulith/search/RemoteModulithSearchClient";
import { collectText } from "@ext/serach/modulith/utils/collectText";
import { getLang } from "@ext/serach/modulith/utils/getLang";
import { getValidCatalogItems } from "@ext/serach/modulith/utils/getValidCatalogItems";
import { trimAroundHighlights } from "@ext/serach/modulith/utils/trimAroundHighlights";
import { CATALOG_PARALLEL_LIMIT, type IndexingProgress, WorkspaceState } from "@ext/serach/modulith/WorkspaceState";
import type {
	InProgressItem,
	ProgressArgs,
	PropertyFilter,
	ResourceFilter,
	SearcherProgressGenerator,
	SearchResultItem,
	SearchResultMarkItem,
	SearchResultParagraphItem,
} from "@ext/serach/Searcher";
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

export interface ModulithServiceOptions {
	localClient: ModulithSearchClient;
	remoteClient?: RemoteModulithSearchClient;
	wm: WorkspaceManager;
	sap: SearchArticleParser;
	builtCatalogs: BuiltCatalogs;
	caches: SearchCaches;
	/** The share of cache hits each pass parses again to check them: see `cacheVerifyShare` in `createModulithService.ts`. */
	cacheVerifyShare?: number;
	immediateIndexing?: boolean;
	resourceSearchEnabled?: boolean;
	failOnRemoteError?: boolean;
	/** For an index that a commit serializes whole in memory: the commit and the attachment parses do not overlap */
	pauseResourceParsingOnCommit?: boolean;
}

const PROGRESS_UPDATE_TIMEOUT_MS = 500;

const RESOURCE_ARTICLES_UPDATE_BUFFER_SIZE = 20;

const COMMIT_DEBOUNCE_TIME_MS = 5000;
// A reload loses what was indexed since the last commit; each commit rewrites the whole index file.
const REQUIRED_COMMIT_DEBOUNCE_TIME_MS = 15 * 1000;
// A commit of a large index takes seconds, tens of them under load, and attachments wait for it: commits are spaced
// out so that they take at most a tenth of the time.
const REQUIRED_COMMIT_DURATION_FACTOR = 10;

export class ModulithService {
	private _idleCommitTimer: ReturnType<typeof setTimeout> | undefined;
	private _requiredCommitTimer: ReturnType<typeof setTimeout> | undefined;
	private _lastCommitDurationMs = 0;
	private _activeUpdates = 0;
	private _isCommitting = false;
	private _needCommitAfterCurrent = false;
	private readonly _stateByWorkspace = new Map<WorkspacePath, WorkspaceState>();
	private readonly _purgedUnlisted = new Set<string>();

	constructor(private readonly _options: ModulithServiceOptions) {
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

	async indexVersion(): Promise<number> {
		return (await this._getOrCreateState(this._options.wm.current())).indexVersion;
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
		const state = await this._getOrCreateState(curWs);
		const release = await state.lockIndexing();

		try {
			const catalogNames = catalogName
				? [BaseCatalog.parseName(catalogName).name]
				: this._indexedCatalogNames(curWs);
			if (!catalogName) await this._purgeUnlistedOnce(state, curWs);
			await this._updateIndexImpl(state, curWs, catalogNames, force !== true);
		} finally {
			release();
		}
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
		if (signal?.aborted) return [];

		const keyPhraseRes = items.map((x) => {
			if (!x.query) {
				return [];
			}

			return state.keyPhraseSearcher.search(x.query, (item) => {
				if (item.wsPath !== wsPath) {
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

			const searchBatch = searchRes[si];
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
		await this._flushCommitClient();
		await this._options.localClient.terminate();
		await this._options.sap.terminate();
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
		const state = await this._getOrCreateState(ws);
		const release = await state.lockIndexing();
		try {
			await this._removeCatalogFromIndex(state, catalogName);
		} finally {
			release();
		}
	}

	/** The caller holds the indexing lock or the catalog's own one. */
	private async _removeCatalogFromIndex(state: WorkspaceState, catalogName: string): Promise<void> {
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
		await this._removeCatalogFromIndex(state, catalogName);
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

		try {
			await traced("search-catalog-actualize", () =>
				this._actualizeCatalogImpl(state, wsPath, fp, catalog, progressCallback, resourceProgressCallback),
			);
			// A change that landed during the pass may have come after the pass read it: the next pass takes it.
			state.markIndexedCatalog(catalog.name, changesAtStart);
			this._options.builtCatalogs.mark(wsPath, catalog.name);
			state.bumpIndexVersion();
		} catch (error) {
			state.markCatalogIndexingFailed(catalog.name);
			throw error;
		} finally {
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
	): Promise<void> {
		const catalogArticles = getValidCatalogItems(catalog);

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
		state.bumpIndexVersion();

		const aggProgress = new AggregateProgress({
			progress: {
				weights: [5, 95],
			},
			onChange: (p) => progressCallback?.(p),
		});

		this._beginUpdate();
		try {
			await this._updateCatalogSearchArticles(catalog, wsPath, aggProgress.getProgressCallback(0));
			aggProgress.setProgress(0, 1);

			await this._updateSearchArticles(
				state,
				fp,
				catalog,
				wsPath,
				catalogArticles,
				aggProgress.getProgressCallback(1),
				resourceProgressCallback,
			);
			aggProgress.setProgress(1, 1);
		} finally {
			this._endUpdate();
		}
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

		const withRemote = Boolean(this._options.remoteClient);
		const language = resolveLanguage();
		const recipe = await this._options.sap.recipe(state.resourceSearchEnabled, withRemote, language);
		const check = new DependencyCheck(workspaceFingerprints(snapshotOf(this._options.wm.current())));
		const verifies = () => this._verifiesHit();
		const parse = async (fromScratch: boolean, progress?: ProgressCallback) => {
			const cache = await this._options.caches.cacheOf(wsPath, catalog.name, recipe);
			const parseCache: ParseCache = { entries: cache, check, language, verifies, stale: [], fromScratch };
			const parsed = await this._options.sap.getSearchArticles(
				wsPath,
				fp,
				catalog,
				catalogArticles,
				state.resourceSearchEnabled,
				withRemote,
				progress,
				parseCache,
			);
			if (parseCache.stale.length)
				addEvent("cache-stale", Level.Important, {
					catalog: catalog.name,
					articles: parseCache.stale.join("\n"),
				});
			return { ...parsed, cache, stale: parseCache.stale.length > 0 };
		};
		let parsed = await parse(false, aggProgress.getProgressCallback(0));
		// A sample that caught a stale entry speaks for the hits nobody checked: the catalog is parsed anew, from
		// scratch, the memory the stale entry may have come from left out. The bar waits where it is meanwhile.
		if (parsed.stale && (this._options.cacheVerifyShare ?? 0) < 1) {
			await this._options.caches
				.drop(wsPath, catalog.name)
				.catch((error) => addEvent("cache-drop-failed", Level.Important, { error: String(error) }));
			parsed = await parse(true);
		}
		const { searchArticles, resourcesInfo, remoteSearchArticles, cache } = parsed;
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

		await this._updateBothClients(searchArticles, filter, remoteSearchArticles, aggProgress.getProgressCallback(1));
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
		let articleIdBuffer = new Set<string>();
		const articleBuffer: ModulithArticle<SearchArticleFileMetadata, SearchArticleItemMetadata>[] = [];
		let unchangedResourcesBuffer = new Set<string>();
		const pdfs = new PdfIndexPass();

		const flushBuffer = async (progressCallback?: ProgressCallback) => {
			const copyArticleBuffer = [...articleBuffer];
			const copyArticleIdBuffer = articleIdBuffer;
			const copyUnchangedResourcesBuffer = unchangedResourcesBuffer;

			bufferSize = 0;
			articleBuffer.length = 0;
			articleIdBuffer = new Set<string>();
			unchangedResourcesBuffer = new Set<string>();

			await this._options.localClient.update({
				articles: copyArticleBuffer,
				filter: {
					metadata: andFilter<SearchArticleKey>([
						eqFilter(["wsPath"], wsPath),
						eqFilter(["catalogId"], catalog.name),
						eqFilter(["type"], "file"),
						inFilter(["articleId"], copyArticleIdBuffer),
						notFilter(inFilter(["id"], copyUnchangedResourcesBuffer)),
					]),
				},
				progressCallback: progressCallback,
			});

			this._debounceCommitClient();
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
				articleIdBuffer.add(articleId);
				articleBuffer.push(...searchArticles);
				unchangedResources.forEach((x) => unchangedResourcesBuffer.add(x));

				if (bufferSize >= RESOURCE_ARTICLES_UPDATE_BUFFER_SIZE) {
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
		}
	}

	/** Whether a cache hit is checked against a parse from scratch: a random share of hits, every one at 1. */
	private _verifiesHit(): boolean {
		const share = this._options.cacheVerifyShare ?? 0;
		return share >= 1 || Math.random() < share;
	}

	private _debounceCommitClient() {
		// Armed once the commit in progress ends: it may not hold this change
		if (this._isCommitting) {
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

	private async _flushCommitClient() {
		if (this._isCommitting) {
			this._needCommitAfterCurrent = true;
			return;
		}

		this._cancelIdleCommit();
		clearTimeout(this._requiredCommitTimer);
		this._requiredCommitTimer = undefined;

		this._isCommitting = true;
		this._needCommitAfterCurrent = false;
		try {
			const commit = async () => {
				const saveBuiltCatalogs = this._options.builtCatalogs.prepareSave();
				await this._commitClient();
				await saveBuiltCatalogs();
			};
			await (this._options.pauseResourceParsingOnCommit
				? this._options.sap.withResourceParsingPaused(commit)
				: commit());
		} finally {
			this._isCommitting = false;
			if (this._needCommitAfterCurrent) {
				this._needCommitAfterCurrent = false;
				this._debounceCommitClient();
			}
		}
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
}

export interface SearchBatchArgs {
	items: {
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
