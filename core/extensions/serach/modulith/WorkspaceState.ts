import { KeyPhraseArticleSearcher } from "@ext/serach/modulith/keyPhrase/KeyPhraseArticleSearcher";
import {
	CombinedProgressManager,
	DefaultProgressManager,
	NullProgressManager,
	type ProgressManager,
} from "@ext/serach/modulith/ProgressManager";
import type { SearchRuntimeHealth } from "@ext/serach/modulith/SearchHealthchecker";
import type { ResourceFilter } from "@ext/serach/Searcher";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import { Lock, MultiLock, SemaphoreLock } from "@ics/article-search-utils";

export const CATALOG_PARALLEL_LIMIT = 5;

export type IndexingProgress = { progress: ProgressManager; resourceProgress: ProgressManager };

export class WorkspaceState {
	private readonly _indexingLock = new Lock();
	private readonly _resourceIndexingLock = new MultiLock();
	private readonly _resourceParsingLock = new MultiLock();
	private readonly _catalogIndexingLock = new MultiLock();
	private readonly _catalogIndexingSemaphore = new SemaphoreLock(CATALOG_PARALLEL_LIMIT);
	private readonly _catalogReindexPending = new Set<string>();
	private readonly _indexingProgressManager = new DefaultProgressManager();
	private readonly _resourceIndexingProgressManager = new DefaultProgressManager();
	private readonly _refreshProgressManager = new DefaultProgressManager();
	private _indexVersion = 0;
	private readonly _indexedCatalogs = new Set<string>();
	/** Changes seen per catalog: a pass that saw a change land meanwhile has not indexed it. */
	private readonly _catalogChanges = new Map<string, number>();
	private readonly _indexingCatalogs = new Set<string>();
	private readonly _failedCatalogs = new Set<string>();
	private _indexingStarted = false;
	private _lastIndexingActivityAt?: number;
	private readonly _keyPhraseSearcher = new KeyPhraseArticleSearcher();

	constructor(
		private readonly _path: WorkspacePath,
		public readonly resourceSearchEnabled: boolean,
	) {}

	get path(): WorkspacePath {
		return this._path;
	}

	get keyPhraseSearcher(): KeyPhraseArticleSearcher {
		return this._keyPhraseSearcher;
	}

	get indexingProgressManager(): ProgressManager {
		return this._indexingProgressManager;
	}

	get resourceIndexingProgressManager(): ProgressManager {
		return this.resourceSearchEnabled ? this._resourceIndexingProgressManager : NullProgressManager.instance();
	}

	/** A first build reports progress to the search dialog; refreshing a built index only tells the healthcheck. */
	progressManagers(firstBuild: boolean): IndexingProgress {
		return firstBuild
			? { progress: this.indexingProgressManager, resourceProgress: this.resourceIndexingProgressManager }
			: { progress: this._refreshProgressManager, resourceProgress: NullProgressManager.instance() };
	}

	get indexVersion(): number {
		return this._indexVersion;
	}

	bumpIndexVersion(): void {
		this._indexVersion++;
	}

	get resourceParsingLock(): MultiLock {
		return this._resourceParsingLock;
	}

	lockIndexing(): Promise<() => void> {
		return this._indexingLock.lock();
	}

	lockResourceIndexing(key: string): Promise<() => void> {
		return this._resourceIndexingLock.lock(key);
	}

	async startCatalogIndexing(catalogName: string): Promise<(() => void) | null> {
		if (this._catalogReindexPending.has(catalogName)) return null;

		this._catalogReindexPending.add(catalogName);

		const release = await this.lockCatalogIndexing(catalogName);
		this._catalogReindexPending.delete(catalogName);
		return release;
	}

	async lockCatalogIndexing(catalogName: string): Promise<() => void> {
		const semaphoreRelease = await this._catalogIndexingSemaphore.lock();
		const catalogRelease = await this._catalogIndexingLock.lock(catalogName);
		return () => {
			catalogRelease();
			semaphoreRelease();
		};
	}

	hasIndexedCatalog(catalogName: string): boolean {
		return this._indexedCatalogs.has(catalogName);
	}

	/** What `markIndexedCatalog` compares with: take it when a pass starts. */
	catalogChanges(catalogName: string): number {
		return this._catalogChanges.get(catalogName) ?? 0;
	}

	/** A pass that started at `changesAtStart` and saw a change land meanwhile leaves the catalog for the next one. */
	markIndexedCatalog(catalogName: string, changesAtStart = this.catalogChanges(catalogName)): void {
		if (changesAtStart === this.catalogChanges(catalogName)) this._indexedCatalogs.add(catalogName);
		this._indexingCatalogs.delete(catalogName);
		this._failedCatalogs.delete(catalogName);
	}

	resetIndexedCatalog(catalogName: string): void {
		this._indexedCatalogs.delete(catalogName);
		this._catalogChanges.set(catalogName, this.catalogChanges(catalogName) + 1);
	}

	resetIndexedCatalogs(): void {
		for (const catalogName of [...this._indexedCatalogs]) this.resetIndexedCatalog(catalogName);
	}

	startCatalogHealthcheck(catalogName: string): void {
		this._indexingStarted = true;
		this._lastIndexingActivityAt = Date.now();
		this._indexingCatalogs.add(catalogName);
		this._failedCatalogs.delete(catalogName);
	}

	markCatalogIndexingFailed(catalogName: string): void {
		this._indexingCatalogs.delete(catalogName);
		this._failedCatalogs.add(catalogName);
	}

	removeCatalogHealthcheck(catalogName: string): void {
		this._indexingCatalogs.delete(catalogName);
		this._failedCatalogs.delete(catalogName);
	}

	getSearchHealth(configuredCatalogs: Iterable<string>): SearchRuntimeHealth {
		const catalogs = [...configuredCatalogs];
		if (catalogs.length === 0 || !this._indexingStarted) return { phase: "no-data" };
		if (catalogs.some((catalog) => this._failedCatalogs.has(catalog))) return { phase: "failed" };
		if (catalogs.some((catalog) => this._indexingCatalogs.has(catalog))) return this._indexingHealth();
		if (catalogs.every((catalog) => this._indexedCatalogs.has(catalog))) return { phase: "ready" };

		return this._indexingHealth();
	}

	private _indexingHealth(): SearchRuntimeHealth {
		return {
			phase: "indexing",
			progress: (this._indexingProgressManager.hasProgresses()
				? this._indexingProgressManager
				: this._refreshProgressManager
			).getTotalProgress(),
			lastProgressAt: latest(
				this._indexingProgressManager.getLastProgressAt(),
				this._refreshProgressManager.getLastProgressAt(),
				this._lastIndexingActivityAt,
			),
		};
	}

	getCombinedProgressManager(resourceFilter?: ResourceFilter): CombinedProgressManager {
		let pms: ProgressManager[] = [];
		switch (resourceFilter) {
			case "without": {
				pms = [this._indexingProgressManager];
				break;
			}
			case "only": {
				pms = [this._resourceIndexingProgressManager];
				break;
			}
			default: {
				pms = this.resourceSearchEnabled
					? [this._indexingProgressManager, this._resourceIndexingProgressManager]
					: [this._indexingProgressManager];
				break;
			}
		}

		return new CombinedProgressManager(pms);
	}
}

const latest = (...times: (number | undefined)[]): number | undefined => {
	const known = times.filter((time) => time !== undefined);
	return known.length ? Math.max(...known) : undefined;
};
