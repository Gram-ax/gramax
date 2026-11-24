import type { UnsubscribeToken } from "@core/Event/EventEmitter";
import { getScopeSeparator, hasScopeSeparator } from "@ext/versioning/addScopeToPath";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import { LRUCache } from "lru-cache";

export enum ApplicationCacheZone {
	Navigation = "navigation",
	Revisions = "revisions",
}

export interface ApplicationCacheScope {
	workspacePath: string;
	catalogName: string;
}

export interface ApplicationCacheLimits {
	navigation: number;
	revisions: number;
}

export interface ApplicationCacheTtls {
	navigation: number;
	revisions: number;
}

type CacheEntry = {
	scope: ApplicationCacheScope;
	value: Promise<unknown>;
	owner?: WeakRef<object>;
};

const DEFAULT_LIMITS: ApplicationCacheLimits = {
	navigation: 20,
	revisions: 30,
};

const FIVE_MINUTES = 5 * 60 * 1_000;
const DEFAULT_TTLS: ApplicationCacheTtls = {
	navigation: FIVE_MINUTES,
	revisions: FIVE_MINUTES,
};

export default class ApplicationCache {
	private readonly _zones: Record<ApplicationCacheZone, LRUCache<string, CacheEntry>>;
	private _workspaceChangedSubscription: UnsubscribeToken;

	constructor(limits: ApplicationCacheLimits = DEFAULT_LIMITS, ttls: ApplicationCacheTtls = DEFAULT_TTLS) {
		this._zones = {
			[ApplicationCacheZone.Navigation]: new LRUCache({
				max: limits.navigation,
				ttl: ttls.navigation,
			}),
			[ApplicationCacheZone.Revisions]: new LRUCache({
				max: limits.revisions,
				ttl: ttls.revisions,
				updateAgeOnGet: true,
			}),
		};
	}

	getOrCreate<T>(
		zone: ApplicationCacheZone,
		scope: ApplicationCacheScope,
		key: string,
		load: () => Promise<T>,
		owner?: object,
	): Promise<T> {
		const cache = this._zones[zone];
		const internalKey = this._getInternalKey(scope, key);
		const cached = cache.get(internalKey);
		if (cached && (owner ? cached.owner?.deref() === owner : !cached.owner)) return cached.value as Promise<T>;

		let value: Promise<T>;
		try {
			value = Promise.resolve(load());
		} catch (error) {
			return Promise.reject(error);
		}

		cache.set(internalKey, { scope, value, owner: owner ? new WeakRef(owner) : undefined });
		void value.catch(() => {
			if (cache.peek(internalKey)?.value === value) cache.delete(internalKey);
		});
		return value;
	}

	invalidateCatalog(scope: ApplicationCacheScope, zones = Object.values(ApplicationCacheZone)): void {
		const versionPrefix = hasScopeSeparator(scope.catalogName) ? null : scope.catalogName + getScopeSeparator();
		const matchesCatalog = (catalogName: string) =>
			catalogName === scope.catalogName || (!!versionPrefix && catalogName.startsWith(versionPrefix));

		for (const cache of zones.map((zone) => this._zones[zone])) {
			const keys = Array.from(cache.entries())
				.filter(
					([, entry]) =>
						entry.scope.workspacePath === scope.workspacePath && matchesCatalog(entry.scope.catalogName),
				)
				.map(([key]) => key);
			for (const key of keys) cache.delete(key);
		}
	}

	clear(): void {
		for (const cache of Object.values(this._zones)) cache.clear();
	}

	mountWorkspace(wm: WorkspaceManager): void {
		const invalidateCatalog = (catalogName: string) => {
			this.invalidateCatalog({ workspacePath: wm.current().path(), catalogName }, [
				ApplicationCacheZone.Navigation,
			]);
		};

		wm.onCatalogChange(({ catalog }) => invalidateCatalog(catalog.name));
		wm.onCatalogAdd(({ catalog }) => invalidateCatalog(catalog.name));
		wm.onCatalogRemove(({ name }) => invalidateCatalog(name));
		this._workspaceChangedSubscription = wm.events.on("workspace-changed", () => this.clear());
	}

	private _getInternalKey(scope: ApplicationCacheScope, key: string): string {
		return `${scope.workspacePath}\0${scope.catalogName}\0${key}`;
	}
}
