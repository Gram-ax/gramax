import type ApplicationCache from "@app/cache/ApplicationCache";
import { ApplicationCacheZone } from "@app/cache/ApplicationCache";
import type { AppConfig } from "@app/config/AppConfig";
import type { UnsubscribeToken } from "@core/Event/EventEmitter";
import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type CatalogEntry from "@core/FileStructue/Catalog/CatalogEntry";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import type Repository from "@ext/git/core/Repository/Repository";
import { addScopeToFolderPath } from "@ext/versioning/addScopeToPath";
import GitTreeFileProvider from "@ext/versioning/GitTreeFileProvider";
import type { Workspace } from "@ext/workspace/Workspace";

type LoadVersion = () => Promise<CatalogEntry | Catalog>;

export default class CatalogVersionResolver implements EventHandlerCollection {
	private _workspaceSubscriptions: UnsubscribeToken[] = [];
	private _catalogs = new WeakMap<Catalog, Map<string, LoadVersion>>();
	private _syncSubscriptions = new WeakMap<Repository, UnsubscribeToken>();
	private _versionUpdates = new WeakMap<Catalog, UnsubscribeToken>();

	constructor(
		private _workspace: Workspace,
		private _config: AppConfig,
		private _cache?: ApplicationCache,
	) {}

	mount(): void {
		if (!this._config.versioning.enabled) return;

		this._workspaceSubscriptions.push(
			this._workspace.events.on("on-catalog-resolve", async ({ mutableCatalog, metadata }) => {
				const refname = metadata;
				if (!refname) return;

				if (!mutableCatalog.catalog) return;

				const gvc = mutableCatalog.catalog?.repo?.gvc;
				if (!gvc) return;
				if (!mutableCatalog.catalog.props.resolvedVersions?.find((t) => t.encodedName === refname)) return;

				const versions = this._catalogs.get(mutableCatalog.catalog);
				const version = await versions?.get(refname)?.();
				if (version) mutableCatalog.catalog = await version.load();
			}),
		);

		this._workspaceSubscriptions.push(
			this._workspace.events.on("on-catalog-entry-resolve", async ({ mutableEntry, name, metadata }) => {
				const refname = metadata;
				if (!refname) return;

				if (!mutableEntry.entry) {
					const split = name?.split("/");
					if (split?.length === 2) mutableEntry.entry = await this._workspace.getContextlessCatalog(split[0]);
				}

				const gvc = mutableEntry.entry?.repo?.gvc;
				if (!gvc) return;
				if (!mutableEntry.entry.props.resolvedVersions?.find((t) => t.encodedName === refname)) return;

				// Catalog versions are only loaded if the catalog itself is loaded.
				// As long as Catalog.load() returns this and the reference will be the same, this will work
				const versions = this._catalogs.get(mutableEntry.entry.upgrade("catalog"));
				const version = await versions?.get(refname)?.();
				if (version) mutableEntry.entry = version;
			}),
		);

		this._workspaceSubscriptions.push(
			this._workspace.events.on("add-catalog", async ({ catalog }) => {
				if (!catalog.repo) return;

				await this._updateCatalog(catalog);
				this._subscribeToSync(catalog);
			}),
		);
	}

	// A reloaded catalog comes back with the same repository: the previous instance must stop listening to its sync.
	// The emitter holds listeners by a weak token, so the token is kept here to keep the listener alive.
	private _subscribeToSync(catalog: Catalog) {
		const repo = catalog.repo;
		const previous = this._syncSubscriptions.get(repo);
		if (previous) repo.events.off(previous);

		const token = repo.events.on("sync", async () => {
			await this._updateCatalog(catalog);
		});
		this._syncSubscriptions.set(repo, token);
	}

	// TODO: Store oid->refname mapping and compare oids to detect changes; don't reset the versioned catalog if it's not needed
	private async _updateCatalog(catalog: Catalog) {
		if (!catalog?.repo?.gvc || catalog.repo instanceof BrokenRepository || !catalog.props.versions) {
			if (this._catalogs.delete(catalog)) this._invalidateNavigation(catalog);
			return;
		}

		const repo = catalog.repo;
		let gitfp = this._workspace.getFileProvider().at(catalog.basePath);
		if (!(gitfp instanceof GitTreeFileProvider)) {
			const git = new GitCommands(this._workspace.getFileProvider().default(), catalog.basePath);
			gitfp = new GitTreeFileProvider(git);
		}

		const versions = catalog.props.versions;
		const resolvedVersions = await repo.gvc.getReferencesByGlob(versions);
		catalog.props.resolvedVersions = resolvedVersions;

		const fs = this._workspace.getFileStructure();
		const entries = new Map<string, LoadVersion>();

		for (const resolvedVersion of resolvedVersions) {
			const path = addScopeToFolderPath(catalog.basePath, resolvedVersion.name);
			fs.fp.mount(path, gitfp);

			let loaded: Promise<CatalogEntry | Catalog> | undefined;
			entries.set(resolvedVersion.encodedName, () => {
				loaded ??= fs
					.getCatalogEntryByPath(path, false, { resolvedVersion, versions, resolvedVersions })
					.then((entry) => {
						entry.setRepository(repo);
						entry.setLoadCallback((c) => {
							const previous = this._versionUpdates.get(c);
							if (previous) c.events.off(previous);
							const token = c.events.on("update", async () => {
								const current = await this._workspace.getContextlessCatalog(catalog.name);
								await current?.update();
							});
							this._versionUpdates.set(c, token);
							c.setRepository(repo, false);
							loaded = Promise.resolve(c);
						});
						return entry;
					})
					.catch((error) => {
						loaded = undefined;
						throw error;
					});
				return loaded;
			});
		}

		this._catalogs.set(catalog, entries);
		this._invalidateNavigation(catalog);
	}

	private _invalidateNavigation(catalog: Catalog) {
		if (!this._cache) return;
		const workspacePath = this._workspace.path();
		this._cache.invalidateCatalog({ workspacePath, catalogName: catalog.name }, [ApplicationCacheZone.Navigation]);
		const folderName = catalog.basePath.nameWithExtension;
		if (folderName && folderName !== catalog.name) {
			this._cache.invalidateCatalog({ workspacePath, catalogName: folderName }, [
				ApplicationCacheZone.Navigation,
			]);
		}
	}
}
