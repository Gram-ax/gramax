import type { AppConfig } from "@app/config/AppConfig";
import { getWebhookSourceData } from "@core/AutoPull/AutoPull";
import { withoutPulls } from "@core/AutoPull/PullDebounce";
import type Context from "@core/Context/Context";
import { createEventEmitter, type Event, type EventArgs, type UnsubscribeToken } from "@core/Event/EventEmitter";
import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type CatalogEntry from "@core/FileStructue/Catalog/CatalogEntry";
import type CatalogEvents from "@core/FileStructue/Catalog/CatalogEvents";
import type { CatalogFilesUpdated, CatalogRename, CatalogUpdate } from "@core/FileStructue/Catalog/CatalogEvents";
import {
	type CatalogRegistration,
	normalizeCatalogFolder,
	type ReservedCatalogName,
} from "@core/FileStructue/Catalog/CatalogRegistry";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import FileStructure from "@core/FileStructue/FileStructure";
import ItemExtensions from "@core/FileStructue/Item/ItemExtensions";
import isCatalogDirName from "@core/FileStructue/isCatalogDirName";
import type { OperationSettledListener, OperationState } from "@core/Operations/Operation";
import type YamlFileConfig from "@core/utils/YamlFileConfig";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { getGitErrorCode, getReadableErrorText } from "@ext/git/core/GitCommands/errors/logic/getGitErrorText";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type Repository from "@ext/git/core/Repository/Repository";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import t from "@ext/localization/locale/translate";
import { addEvent, Level, trace, traced } from "@ext/loggers/opentelemetry";
import cloneSubject from "@ext/storage/logic/cloneSubject";
import { InvalidSourceDataErrorCode } from "@ext/storage/logic/SourceDataProvider/error/InvalidSourceData";
import type SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type { FsEventDto } from "@ext/Watchers/FsEvent";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import type { ItemRefStatus } from "@ext/Watchers/model/ItemStatus";
import WorkspaceEventHandlers from "@ext/workspace/events/WorkspaceEventHandlers";
import { renameCatalogInWorkspaceLayout } from "@ext/workspace/layout/workspaceLayout";
import type WorkspaceAssets from "@ext/workspace/WorkspaceAssets";
import type { WorkspaceConfig, WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import assert from "assert";

export type CatalogFsChanged = { catalogName: string; events: FsEventDto[] };

export type WorkspaceEvents = Event<"add-catalog", { catalog: Catalog }> &
	Event<"remove-catalog", { name: string }> &
	Event<"merge", EventArgs<CatalogEvents, "merge">> &
	Event<"sync", EventArgs<CatalogEvents, "sync">> &
	Event<"checkout", EventArgs<CatalogEvents, "checkout">> &
	Event<"reset", EventArgs<CatalogEvents, "reset">> &
	Event<"before-connect-repository", { catalog: Catalog }> &
	Event<"repository-set", EventArgs<CatalogEvents, "repository-set">> &
	Event<"resolve-category", EventArgs<CatalogEvents, "resolve-category">> &
	Event<"catalog-changed", CatalogFilesUpdated> &
	Event<"catalog-fs-changed", CatalogFsChanged> &
	Event<"on-catalog-resolve", { mutableCatalog: { catalog: Catalog }; metadata: string }> &
	Event<"on-catalog-entry-resolve", { mutableEntry: { entry: BaseCatalog }; name: string; metadata: string }> &
	Event<"on-entries-read", { mutableEntries: { entries: CatalogEntry[] } }> &
	/** The catalogs are in the workspace, each with its repository. */
	Event<"initialized"> &
	Event<"config-updated">;

export type WorkspaceInitCallback = (workspace: Workspace) => EventHandlerCollection[];

/** With server credentials `sourceName` receives the server's token: it must come from server configuration. */
export type CatalogSource = {
	sourceName: string;
	sourceType: SourceType;
	group: string;
	repositoryName: string;
	branch?: string;
};

/** `server`: the server's own token (`WEBHOOK_TOKEN`, else `AUTO_PULL_TOKEN`), which no command may ask for. */
export type CloneCredentials = { ctx: Context } | { server: true };

export type CloneCatalogArgs = { path: Path; name: string; source: CatalogSource; credentials: CloneCredentials };

export type CloneCatalogResult = { ok: true } | { ok: false; error: string; code?: GitErrorCode };

export type WorkspaceInitProps = {
	fs: FileStructure;
	rp: RepositoryProvider;
	path: WorkspacePath;
	config: YamlFileConfig<WorkspaceConfig>;
	assets: WorkspaceAssets;
	appConfig: AppConfig;
	onInit?: WorkspaceInitCallback;
};

type PendingCatalogRename = {
	rename: CatalogRename;
	destination: Path;
	sourceName: string;
	reload?: "tree" | "full";
};

export class Workspace {
	private _entries = new Map<string, BaseCatalog>();
	private _entriesByFolder: Map<string, BaseCatalog> = null;
	private _unwatchFolders = new Map<string, () => void>();
	private _events = createEventEmitter<WorkspaceEvents>();
	private _catalogSubscriptions = new WeakMap<
		BaseCatalog,
		{ events: Catalog["events"]; tokens: UnsubscribeToken[]; rename: UnsubscribeToken }
	>();
	private _catalogRenames = new Map<string, PendingCatalogRename>();
	private _catalogReloads = new Map<string, Promise<Catalog>>();
	private _layoutRenameSave = Promise.resolve();
	private _clones = new Map<string, { source: string; result: Promise<CloneCatalogResult> }>();
	private _initialized = false;

	protected constructor(
		private _path: WorkspacePath,
		protected _config: YamlFileConfig<WorkspaceConfig>,
		private _fs: FileStructure,
		private _rp: RepositoryProvider,
		protected _assets: WorkspaceAssets,
	) {}

	static async init({ fs, rp, path, config, assets, onInit, appConfig }: WorkspaceInitProps) {
		return await traced("Workspace.init", { level: Level.Commands, args: [path], omitResult: true }, async () => {
			const entries = await fs.getCatalogEntries();
			const workspace = new this(path, config, fs, rp, assets);
			const events = onInit?.(workspace);
			new WorkspaceEventHandlers(workspace, rp, events, appConfig).mount();

			const mutableEntries = { entries };
			await workspace._events.emitInOrder("on-entries-read", { mutableEntries });

			fs.fp.watch(workspace._onItemChanged.bind(workspace));
			await workspace._initRepositories(mutableEntries.entries, fs.fp);
			workspace._initialized = true;
			await workspace._events.emit("initialized", {});

			addEvent("read-workspaces", Level.Full, { count: mutableEntries.entries.length });

			return workspace;
		});
	}

	get events() {
		return this._events;
	}

	path() {
		return this._path;
	}

	async config(_forceUpdate = false) {
		return Promise.resolve(this._config.inner());
	}

	async isGitServerUnderMaintenance(): Promise<boolean> {
		return Promise.resolve(false);
	}

	/** Groups of words the search treats as the same; only a GES workspace on the portal has them. */
	searchSynonyms(): string[][] {
		return [];
	}

	yaml() {
		return this._config;
	}

	async getCatalog(name: string, ctx: Context): Promise<ContextualCatalog> {
		const catalog = await this.getContextlessCatalog(name);
		return catalog?.ctx(ctx);
	}

	@trace({ level: Level.Full })
	async getContextlessCatalog(name: string): Promise<Catalog> {
		const { name: n, metadata } = BaseCatalog.parseName(name);
		const catalog = await this._entries.get(n)?.upgrade("catalog", true);
		const mutableCatalog = { catalog };
		await this.events.emit("on-catalog-resolve", {
			mutableCatalog,
			metadata,
		});
		return mutableCatalog.catalog;
	}

	@trace({ level: Level.Internal })
	async refreshCatalog(name: string) {
		const catalog = await this.getContextlessCatalog(name);
		await this._reloadCatalog(catalog, false, { filesChanged: true });
	}

	/** Recover catalog creation or removal when the writing tab could not broadcast it. */
	async recoverCatalogEntries(): Promise<void> {
		const fp = this.getFileProvider();
		const onDisk = new Map((await this._fs.getCatalogEntries()).map((entry) => [entry.name, entry]));
		for (const [name, entry] of this._entries) {
			const diskEntry = onDisk.get(name);
			if (diskEntry?.basePath.compare(entry.basePath) || (await fp.exists(entry.basePath))) continue;
			await this.removeCatalog(name, false);
		}
		for (const [name, entry] of onDisk) {
			if (!this._entries.has(name)) await this._initEntry(entry, fp);
		}
	}

	// Reconcile a single catalog's in-memory state with what is currently on disk. Used by peer-refresh
	// (replicas on a shared volume): a sibling may have cloned it (add), pulled/checked-out/reset it (refresh),
	// or removed it (drop from memory). Returns what was done so the caller can map it to a response.
	@trace({ level: Level.Internal })
	async reconcileCatalogFromDisk(name: string): Promise<"refreshed" | "added" | "removed" | "not-found"> {
		const { name: n } = BaseCatalog.parseName(name);
		// The name comes from an untrusted peer-refresh request: reject separators / traversal before touching disk.
		if (!n || n.includes("/") || n.includes("\\") || n === "." || n === "..") return "not-found";
		const known = this._entries.get(n);
		const path = known ? known.basePath : (this._fs.catalogRegistry.pathOf(n) ?? new Path(n));
		const entry = await this._fs.getCatalogEntryByPath(path);
		const inMemory = !!known;

		if (entry) {
			if (inMemory) {
				await this.refreshCatalog(name);
				return "refreshed";
			}
			await this.addCatalog(await entry.load());
			return "added";
		}

		if (inMemory) {
			await this.removeCatalog(name, false);
			return "removed";
		}
		return "not-found";
	}

	@trace({ level: Level.Full })
	async getBaseCatalog(name: string): Promise<BaseCatalog> {
		const { name: n, metadata } = BaseCatalog.parseName(name);
		const entry = this._entries.get(n);
		const mutableEntry = { entry };
		await this._events.emit("on-catalog-entry-resolve", {
			mutableEntry,
			name,
			metadata,
		});
		return mutableEntry.entry;
	}

	getAllCatalogs(): Map<string, BaseCatalog> {
		return this._entries;
	}

	/** The loaded catalog whose folder holds the workspace-relative `path`; the deepest folder wins. */
	getBaseCatalogByPath(path: Path): BaseCatalog | undefined {
		this._entriesByFolder ??= new Map(
			Array.from(this._entries.values(), (entry): [string, BaseCatalog] => [
				entry.basePath.removeExtraSymbols.value,
				entry,
			]),
		);
		for (let folder = path.removeExtraSymbols; ; folder = folder.parentDirectoryPath) {
			const entry = this._entriesByFolder.get(folder.value);
			if (entry || !folder.value) return entry;
		}
	}

	getFileStructure(): FileStructure {
		return this._fs;
	}

	getFileProvider() {
		return this.getFileStructure().fp;
	}

	getAssets() {
		return this._assets;
	}

	@trace({ level: Level.Internal })
	async removeCatalog(name: string, deleteFromFs = true) {
		await RepositoryProvider.resetRepo();
		const catalog = await this.getBaseCatalog(name);
		if (!catalog) return;
		const folder = deleteFromFs ? this._getOwnFolder(catalog) : null;

		catalog.repo.unsubscribeEvents();

		// A fetch that runs on in the deleted folder writes into the clone that replaces it.
		if (folder)
			await withoutPulls(name, async () => {
				await this.getFileProvider().delete(folder, false);
				this._deleteEntry(name);
			});
		else this._deleteEntry(name);

		await this._events.emit("remove-catalog", { name });
	}

	@trace({ level: Level.Internal })
	async removeCatalogByPath(path: Path, deleteFromFs = true): Promise<void> {
		const folder = normalizeCatalogFolder(path);
		const entries = Array.from(this._entries.values());
		const entry = entries.find((e) => e.basePath.compare(folder));
		const lowerFolder = new Path(folder.value.toLowerCase());
		// `Docs` and `docs` are siblings where case matters and one folder where it does not, so only deeper counts.
		const holds = (other: Path) =>
			other.compare(folder) || !!lowerFolder.subDirectory(new Path(other.value.toLowerCase()))?.value;
		const holdsAnother = entries.some((other) => other !== entry && holds(other.basePath));
		assert(!(deleteFromFs && holdsAnother), `'${folder.value}' holds another catalog and is not deleted`);

		await RepositoryProvider.resetRepo();
		entry?.repo.unsubscribeEvents();

		const fp = this.getFileProvider();
		if (deleteFromFs && (await fp.exists(folder))) await fp.delete(folder, false);

		if (!entry) return;
		this._deleteEntry(entry.name);
		await this._events.emit("remove-catalog", { name: entry.name });
	}

	/** Call from an `on-entries-read` handler: a registration lasts until the next workspace init. */
	@trace({ level: Level.Internal, omitArgs: true })
	async registerCatalog(
		mutableEntries: { entries: CatalogEntry[] },
		registration: CatalogRegistration,
	): Promise<void> {
		const folder = this._fs.catalogRegistry.register(registration);
		const entry = await this._fs.getCatalogEntryByPath(folder, false);
		const isDisplaced = (other: BaseCatalog) =>
			other.name.toLowerCase() === entry.name.toLowerCase() ||
			other.basePath.removeExtraSymbols.value.toLowerCase() === folder.value.toLowerCase();

		const { entries } = mutableEntries;
		for (let i = entries.length - 1; i >= 0; i--) if (isDisplaced(entries[i])) entries.splice(i, 1);
		entries.push(entry);
		if (!this._initialized) return;

		for (const displaced of Array.from(this._entries.values()).filter(isDisplaced))
			await this.removeCatalogByPath(displaced.basePath, false);
		await this._initEntry(entry, this.getFileProvider());
	}

	/** The catalog leaves the workspace and its files stay; a catalog it displaced returns at the next init. */
	async unregisterCatalog(path: Path): Promise<void> {
		const folder = normalizeCatalogFolder(path);
		this._fs.catalogRegistry.unregister(folder);
		await this.removeCatalogByPath(folder, false);
	}

	reserveCatalogName(name: string, error: () => string): void {
		this._fs.catalogRegistry.reserve(name, error);
	}

	isRegisteredCatalog(catalog: BaseCatalog): boolean {
		return !!this._fs.catalogRegistry.resolve(catalog.basePath);
	}

	unreserveCatalogName(name: string): void {
		this._fs.catalogRegistry.unreserve(name);
	}

	/** The folder of the catalog named `name`, which may differ from the name. */
	folderOf(name: string): Path | undefined {
		return this._entries.get(name)?.basePath ?? this._fs.catalogRegistry.pathOf(name);
	}

	/** A user names a first-level folder, and one the scan skips could not be read back. */
	userCatalogNameError(name: string, current?: Path): string | null {
		if (!isCatalogDirName(name)) return t("catalog.error.unreadable-name");
		return this.catalogNameError(name, current ? current.getNewName(name) : new Path(name), current);
	}

	cloneFolderError(name: string, folder: Path): string | null {
		if (!isCatalogDirName(folder.value)) return t("catalog.error.unreadable-name");
		const reserved = this.reservedCatalogNameError(name, folder);
		if (reserved) return reserved;
		return this._clashesWithRegistration(name, folder) ? t("catalog.error.already-exist") : null;
	}

	reservedCatalogNames(): ReservedCatalogName[] {
		return this._fs.catalogRegistry.reservedNames;
	}

	reservedCatalogNameError(name: string, folder: Path): string | null {
		const registry = this._fs.catalogRegistry;
		const error = registry.reservedNameError(name);
		if (!error || registry.pathOf(name)?.compare(folder)) return null;
		return error;
	}

	catalogNameError(name: string, folder: Path, current?: Path): string | null {
		const reserved = this.reservedCatalogNameError(name, folder);
		if (reserved) return reserved;

		const lowerName = name.toLowerCase();
		const lowerFolder = folder.removeExtraSymbols.value.toLowerCase();
		if (
			Array.from(this._catalogRenames.values()).some(
				({ destination }) => destination.nameWithExtension.toLowerCase() === lowerName,
			)
		)
			return t("catalog.error.already-exist");
		const isTaken = Array.from(this._entries.values()).some(
			(e) =>
				!(current && e.basePath.compare(current)) &&
				(e.name.toLowerCase() === lowerName ||
					e.basePath.removeExtraSymbols.value.toLowerCase() === lowerFolder),
		);
		return isTaken || this._clashesWithRegistration(name, folder) ? t("catalog.error.already-exist") : null;
	}

	private _clashesWithRegistration(name: string, folder: Path): boolean {
		const lowerName = name.toLowerCase();
		const lowerFolder = folder.removeExtraSymbols.value.toLowerCase();
		const registry = this._fs.catalogRegistry;
		return registry.folders.some((registered) => {
			const lowerRegistered = registered.value.toLowerCase();
			if (lowerRegistered === lowerFolder) return registry.nameAt(registered).toLowerCase() !== lowerName;
			return lowerRegistered.startsWith(`${lowerFolder}/`) || lowerFolder.startsWith(`${lowerRegistered}/`);
		});
	}

	/** Resolves once the catalog is in the workspace. */
	@trace({ level: Level.Important, omitArgs: true })
	async cloneCatalog({ path, name, source, credentials }: CloneCatalogArgs): Promise<CloneCatalogResult> {
		const folder = normalizeCatalogFolder(path);
		const folderName = this._nameAt(folder);
		assert(folderName === name, `the catalog in '${folder.value}' is named '${folderName}', not '${name}'`);

		const sourceKey = JSON.stringify(source);
		const running = this._clones.get(folder.value);
		if (running && running.source !== sourceKey) return { ok: false, error: t("catalog.error.clone-in-progress") };
		if (running) return await running.result;

		const result = this._clone(folder, name, source, credentials);
		this._clones.set(folder.value, { source: sourceKey, result });
		try {
			return await result;
		} finally {
			this._clones.delete(folder.value);
		}
	}

	/** The clone or the recovery going in `folder`, in this window or in another. */
	goingCloneAt(folder: Path): OperationState | null {
		return this._rp.findGoingCloneAt(this._fs.fp.default().rootPath.join(folder));
	}

	onCloneSettled(clone: OperationState, listener: OperationSettledListener): void {
		this._rp.onCloneSettled(clone, listener);
	}

	private _nameAt(folder: Path): string {
		return this._fs.catalogRegistry.resolve(folder)?.name ?? folder.nameWithExtension;
	}

	@trace({ level: Level.Internal })
	addCatalogEntry(catalogEntry: CatalogEntry): void {
		this._setEntry(catalogEntry);
	}

	@trace({ level: Level.Internal })
	async loadCatalogByPath(path: Path, beforeAdd?: (catalog: Catalog) => void): Promise<Catalog> {
		const repo = await this._rp.getRepositoryByPath(path, this.getFileProvider());
		repo?.subscribeFpEvents?.();
		let catalog: Catalog;
		try {
			catalog = await this._fs.getCatalogByPath(path);
			await repo?.flushGitStaging?.({ resume: false });
		} finally {
			repo?.unsubscribeEvents?.();
		}
		beforeAdd?.(catalog);
		await this.addCatalog(catalog, repo);
		return catalog;
	}

	@trace({ level: Level.Internal })
	async addCatalog(catalog: Catalog, existingRepo?: Repository, rename?: CatalogRename): Promise<void> {
		const basePath = catalog.basePath;
		const fp = this.getFileProvider();
		const listed = this._entries.get(catalog.name);
		// Published only with its repository: a caller in between would get a catalog whose storage is null, and a
		// sync on it would answer without fetching.
		const repo = existingRepo?.gvc ? existingRepo : await this._rp.getRepositoryByPath(basePath, fp);
		if (listed && this._entries.get(catalog.name) !== listed) return;
		const pending = this._catalogRenameAt(basePath);
		if (pending && pending.rename !== rename) return;

		this._setEntry(catalog);
		this._bindCatalogEvents(catalog);
		let prev: string;
		if (pending?.destination.compare(basePath) && pending.sourceName !== catalog.name) {
			pending.rename.registered = catalog;
			if (this._entries.has(pending.sourceName)) {
				prev = pending.sourceName;
				this._deleteEntry(prev);
			}
		}

		catalog.setRepository(repo);

		await Promise.all([
			prev ? this._events.emit("remove-catalog", { name: prev }) : undefined,
			this._events.emit("add-catalog", { catalog }),
		]);
	}

	private _catalogRenameAt(path: Path) {
		return (
			this._catalogRenames.get(path.value) ??
			Array.from(this._catalogRenames.values()).find(({ destination }) => destination.compare(path))
		);
	}

	private _bindCatalogEvents(catalog: Catalog) {
		this._unbindCatalogEvents(catalog);
		const rename =
			this._catalogSubscriptions.get(catalog)?.rename ??
			catalog.events.on("before-set-name", ({ catalog, mutableName }) => {
				const path = catalog.basePath.value;
				const listed = this._entries.get(catalog.name);
				if (!listed)
					throw new DefaultError(t("article.page-error.catalog-not-found.desc", { path: catalog.name }));
				if (listed !== catalog) throw new DefaultError(t("try-later"));
				this._assertCanRename(catalog, mutableName.name);
				if (this._catalogReloads.has(path) || this._catalogRenames.has(path))
					throw new DefaultError(t("try-later"));
				const pending: PendingCatalogRename = {
					rename: mutableName,
					destination: catalog.basePath.getNewName(mutableName.name),
					sourceName: catalog.name,
				};
				this._catalogRenames.set(path, pending);
				mutableName.release = async () => {
					let refreshed: Catalog;
					try {
						while (pending.reload) {
							const name = mutableName.registered?.name ?? pending.sourceName;
							const current = await this._entries.get(name)?.upgrade("catalog", true);
							if (!current) break;
							refreshed = await current.update({ rename: mutableName });
						}
						return refreshed;
					} finally {
						this._catalogRenames.delete(path);
					}
				};
			});
		const tokens = [
			catalog.events.on("set-name", ({ catalog, prev }) => this._saveCatalogLayoutRename(prev, catalog.name)),
			catalog.events.on("files-changed", (update) => this.events.emit("catalog-changed", update)),
			catalog.events.on("resolve-category", (args) => this.events.emitSync("resolve-category", args)),
			catalog.events.on("update", async (arg) => {
				const entry = await this._reloadCatalog(catalog, true, arg);
				arg.catalog = entry;
			}),
			catalog.events.on("merge", (args) => this._events.emit("merge", args)),
			catalog.events.on("sync", (args) => this._events.emit("sync", args)),
			catalog.events.on("checkout", (args) => this._events.emit("checkout", args)),
			catalog.events.on("reset", (args) => this._events.emit("reset", args)),
		];
		this._catalogSubscriptions.set(catalog, { events: catalog.events, tokens, rename });
	}

	private async _saveCatalogLayoutRename(prevName: string, nextName: string) {
		if (prevName === nextName) return;
		const save = this._layoutRenameSave.then(async () => {
			const current = this._config.inner();
			const next = renameCatalogInWorkspaceLayout(current, prevName, nextName);
			if (next === current) return;
			this._config.update(next);
			await this._config.save();
		});
		this._layoutRenameSave = save.catch(() => {});
		await save;
	}

	private _unbindCatalogEvents(catalog: BaseCatalog) {
		const subscription = this._catalogSubscriptions.get(catalog);
		if (!subscription) return;
		for (const token of subscription.tokens) subscription.events.off(token);
		// A caller can still be renaming a replaced snapshot. Its name check must reject before it moves anything.
		subscription.tokens = [];
	}

	private _assertCanRename(catalog: Catalog, name: string) {
		if (this.isRegisteredCatalog(catalog)) throw new DefaultError(t("catalog.error.registered-name"));
		const error = this.userCatalogNameError(name, catalog.basePath);
		if (error) throw new DefaultError(error);
	}

	private async _clone(
		path: Path,
		name: string,
		source: CatalogSource,
		credentials: CloneCredentials,
	): Promise<CloneCatalogResult> {
		const nameError = this.catalogNameError(name, path, path);
		if (nameError) return { ok: false, error: nameError };

		const fp = this.getFileProvider();
		if ((await fp.exists(path)) && (await fp.readdir(path)).length)
			return { ok: false, error: t("catalog.error.folder-taken").replace("{{path}}", path.value) };

		const sourceData =
			"ctx" in credentials
				? this._rp.getSourceData<GitSourceData>(credentials.ctx, source.sourceName)
				: getWebhookSourceData(source.sourceName, source.sourceType);
		if (!sourceData)
			return { ok: false, error: t("catalog.error.no-source-data").replace("{{source}}", source.sourceName) };

		const data = { name: source.repositoryName, group: source.group, source: sourceData };
		const outcome = await this._rp.clone(
			this._fs,
			path,
			cloneSubject(this._path, name),
			data,
			false,
			source.branch,
			false,
			async (_, cancelled) => {
				if (!cancelled) await this.loadCatalogByPath(path);
				return false;
			},
		);

		if (outcome.status === "error") return cloneFailure(outcome.error, "server" in credentials);
		if (outcome.status === "cancelled") return { ok: false, error: t("git.clone.error.cannot-clone") };
		return { ok: true };
	}

	@trace({ level: Level.Internal })
	private async _reloadCatalog(
		catalog: Catalog,
		keepRepo = false,
		{ rename, filesChanged }: CatalogUpdate = {},
	): Promise<Catalog> {
		const key = catalog.basePath.value;
		const pending = this._catalogRenameAt(catalog.basePath);
		// Only the rename reads the moving catalog. A reload requested from its own notification can use that tree.
		if (pending && pending.rename !== rename) {
			if (filesChanged && pending.reload !== "full") pending.reload = keepRepo ? "tree" : "full";
			return catalog;
		}
		const current = this._catalogReloads.get(key);
		if (current) {
			addEvent("blocked-concurrent-catalog-reload", Level.Internal, { catalog: catalog.name, path: key });
			return current;
		}

		const requested = pending?.reload;
		if (pending) pending.reload = undefined;
		const reload = (async () => {
			const entry = await this._fs.getCatalogByPath(catalog.basePath);
			const reuseRepo = keepRepo && requested !== "full" && catalog.name === entry.name;
			await this.addCatalog(entry, reuseRepo ? catalog.repo : undefined, rename);
			return entry;
		})();

		this._catalogReloads.set(key, reload);

		try {
			return await reload;
		} catch (error) {
			if (requested && pending.reload !== "full") pending.reload = requested;
			throw error;
		} finally {
			if (this._catalogReloads.get(key) === reload) this._catalogReloads.delete(key);
		}
	}

	@trace({ level: Level.Commands, omitArgs: true, omitResult: true })
	private async _initRepositories(entries: BaseCatalog[], fp: FileProvider): Promise<void> {
		await Promise.all(entries.map((entry) => this._initEntry(entry, fp)));
	}

	private async _initEntry(entry: BaseCatalog, fp: FileProvider): Promise<void> {
		await this._connectEntry(entry, fp);
		this._rp.tryInitEntryCloningStatus(this._path, entry, () => {
			void this._rereadClonedEntry(entry).catch(() => null);
		});
		this._setEntry(entry);
	}

	private async _connectEntry(entry: BaseCatalog, fp: FileProvider): Promise<void> {
		const maybeEntry = entry.upgrade("entry");
		if (maybeEntry) maybeEntry.setLoadCallback((catalog) => this.addCatalog(catalog));
		entry.setRepository(await this._rp.getRepositoryByPath(entry.basePath, fp));
	}

	// A clone reports its result to one workspace instance, not necessarily this one, and this one read the
	// folder while the clone was still writing it.
	@trace({ level: Level.Internal })
	private async _rereadClonedEntry(cloning: BaseCatalog): Promise<void> {
		const isStillHeld = () => this._entries.get(cloning.name) === cloning;
		if (!isStillHeld()) return;

		const entry = await this._fs.getCatalogEntryByPath(cloning.basePath);
		if (entry) await this._connectEntry(entry, this.getFileProvider());

		if (!isStillHeld()) return;
		if (entry) this._setEntry(entry);
		else this._deleteEntry(cloning.name);
	}

	@trace({ level: Level.Internal })
	private async _onItemChanged(items: ItemRefStatus[]): Promise<void> {
		const catalogs = this.getAllCatalogs();

		const updated = new Map<Catalog, ItemRefStatus[]>();

		for (const item of items) {
			const isCatalogRemoved = this._isCatalogWasRemoved(this.getBaseCatalogByPath(item.ref.path), item);
			if (isCatalogRemoved || !catalogs.size) await this._addCatalogIfNeed(item);
			if (isCatalogRemoved) continue;

			const catalog = await this.getBaseCatalogByPath(item.ref.path)?.upgrade("catalog", true);

			if (!(catalog && ItemExtensions.includes(item.ref.path.extension))) continue;

			if (!updated.has(catalog)) updated.set(catalog, []);
			updated.get(catalog).push(item);
		}

		for (const [catalog, items] of updated.entries()) await this.events.emit("catalog-changed", { catalog, items });
	}

	private async _addCatalogIfNeed({ ref, status }: ItemRefStatus) {
		if (!FileStructure.isCatalog(ref.path) || (status !== FileStatus.new && status !== FileStatus.modified)) return;
		const registered = this._fs.catalogRegistry.folderHolding(ref.path);
		const folder = registered ?? ref.path.removeExtraSymbols.rootDirectory;
		if (!registered) {
			const catalogDirs = await FileStructure.getCatalogDirs(this.getFileProvider());
			if (!catalogDirs.some((dir) => dir.name === folder.value)) return;
		}

		const catalog = await this.getFileStructure().getCatalogEntryByPath(folder);
		if (!catalog || this._entries.has(catalog.name)) return;
		await this.addCatalog(await catalog.load());
	}

	private _isCatalogWasRemoved(entry: BaseCatalog | undefined, { ref, status }: ItemRefStatus) {
		const catalogDirIsRemoved = entry && ref.path.compare(entry.basePath);
		const catalogRootFileIsRemoved = FileStructure.isCatalog(ref.path);

		const catalogIsRemoved = (catalogDirIsRemoved || catalogRootFileIsRemoved) && status === FileStatus.delete;
		if (catalogIsRemoved && entry) this._deleteEntry(entry.name);
		return catalogIsRemoved;
	}

	/** The catalog's folder, which it alone owns: never the workspace, a place outside it or another catalog. */
	private _getOwnFolder(catalog: BaseCatalog): Path {
		const folder = FileStructure.getCatalogPath(catalog);
		const inside = folder.removeExtraSymbols.value;
		const outsideWorkspace =
			!inside || inside === "." || inside.split("/").includes("..") || /^([a-zA-Z]:)?\//.test(folder.value);
		// Deeper folders compare case-insensitively, the same folder exactly: `Docs` and `docs` may be two siblings.
		const lowerFolder = new Path(folder.value.toLowerCase());
		const holdsAnother = Array.from(this._entries.values()).some(
			(other) =>
				other !== catalog &&
				(other.basePath.removeExtraSymbols.value === inside ||
					!!lowerFolder.subDirectory(new Path(other.basePath.value.toLowerCase()))?.value),
		);
		if (outsideWorkspace || holdsAnother)
			throw new Error(
				`Catalog '${catalog.name}' cannot be deleted from disk: its folder '${folder.value}' is not its own`,
			);
		return folder;
	}

	// A replaced catalog keeps its key's place in `_entries`: deleting it first would move it to the end, and
	// code that reloads catalogs while iterating them (`syncBackgroundCatalogs`) would then never finish.
	private _setEntry(entry: BaseCatalog) {
		const previous = this._entries.get(entry.name);
		if (previous && previous !== entry) this._unbindCatalogEvents(previous);
		this._unwatchFolder(entry.name);
		this._entries.set(entry.name, entry);
		this._unwatchFolders.set(
			entry.name,
			entry.onBasePathChange(() => {
				this._entriesByFolder = null;
			}),
		);
		this._entriesByFolder = null;
	}

	private _deleteEntry(name: string) {
		const entry = this._entries.get(name);
		if (entry) this._unbindCatalogEvents(entry);
		this._unwatchFolder(name);
		this._entries.delete(name);
		this._entriesByFolder = null;
	}

	private _unwatchFolder(name: string) {
		this._unwatchFolders.get(name)?.();
		this._unwatchFolders.delete(name);
	}
}

type CloneError = { message?: string; props?: { errorCode?: string; showCause?: boolean }; cause?: unknown };

/** A progress set from native code carries the error as plain data, not a `DefaultError`. */
const cloneErrorReason = (error: CloneError | null): string => {
	const shown = error?.props?.showCause && error.cause ? error.cause : error;
	return getReadableErrorText(shown, t("git.clone.error.cannot-clone"));
};

const cloneFailure = (error: CloneError | null, usesServerCredentials: boolean): CloneCatalogResult => {
	const code =
		usesServerCredentials && error?.props?.errorCode === InvalidSourceDataErrorCode
			? GitErrorCode.NotAuthorizedError
			: getGitErrorCode(error);
	return { ok: false, error: cloneErrorReason(error), ...(code ? { code } : {}) };
};
