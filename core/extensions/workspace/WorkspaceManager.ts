import type { AppConfig } from "@app/config/AppConfig";
import { WORKSPACE_CONFIG_FILENAME } from "@app/config/const";
import resolveModule from "@app/resolveModule/backend";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import { createEventEmitter, type Event, type UnsubscribeToken } from "@core/Event/EventEmitter";
import { isPermissionDenied } from "@core/FileProvider/DiskFileProvider/DFPIOError";
import { sweepStaleParts } from "@core/FileProvider/DiskFileProvider/writeFileInChunks";
import type MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { sweepStaleCopies } from "@core/FileProvider/sweepStaleCopies";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type CatalogEntry from "@core/FileStructue/Catalog/CatalogEntry";
import type { CatalogFilesUpdated } from "@core/FileStructue/Catalog/CatalogEvents";
import FileStructure from "@core/FileStructue/FileStructure";
import ResourceTrash from "@core/Resource/ResourceTrash";
import { uniqueName } from "@core/utils/uniqueName";
import YamlFileConfig from "@core/utils/YamlFileConfig";
import { EnterpriseWorkspace } from "@ext/enterprise/EnterpriseWorkspace";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import namedCause from "@ext/errorHandlers/logic/namedCause";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import t from "@ext/localization/locale/translate";
import { Level, trace, traced } from "@ext/loggers/opentelemetry";
import { filterWorkspaceSettings } from "@ext/settings/logic/SettingsResolver";
import { migrateWorkspaceConfig } from "@ext/settings/migration/workspaceMigration";
import NoActiveWorkspace from "@ext/workspace/error/NoActiveWorkspaceError";
import WorkspaceMissingPath from "@ext/workspace/error/UnknownWorkspace";
import WorkspaceAccessDenied from "@ext/workspace/error/WorkspaceAccessDenied";
import UnintializedWorkspace from "@ext/workspace/UnintializedWorkspace";
import { type CatalogFsChanged, Workspace, type WorkspaceInitCallback } from "@ext/workspace/Workspace";
import WorkspaceAssets from "@ext/workspace/WorkspaceAssets";
import type { ClientWorkspaceConfig, WorkspaceConfig, WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import { getSiteDirectoryName } from "../../../apps/cli/src/logic/initialDataUtils/getCatalogName";
import { GesCloudWorkspace } from "../enterprise-cloud/GesCloudWorkspace";
import { type CatalogSource, getCatalogSource, readCatalogSource } from "./catalogSource";
import { watchWorkspace } from "./workspaceWatcher";

export type FSCreatedCallback = (fs: FileStructure) => void;
export type CatalogChangedCallback = (change: CatalogFilesUpdated) => void | Promise<void>;
export type CatalogFsChangedCallback = (change: CatalogFsChanged) => void | Promise<void>;
export type CatalogAddedCallback = (args: { catalog: Catalog }) => void | Promise<void>;
export type CatalogRemovedCallback = (args: { name: string }) => void | Promise<void>;
export type FSCatalogsInitializedCallback = (fp: FileProvider, catalogs: CatalogEntry[]) => void;
export type FSFileProviderFactory = (path: WorkspacePath) => MountFileProvider;

export type WorkspaceManagerConfig = {
	"latest-workspace"?: WorkspacePath;
	workspaces?: WorkspacePath[];
};

export type WorkspaceConfigWithCatalogs = {
	catalogNames: string[];
	config: YamlFileConfig<WorkspaceConfig>;
};
/** What a matcher knows about a found catalog without opening the workspace that holds it. */
export type CatalogCandidate = {
	workspace: { path: WorkspacePath; config: WorkspaceConfig };
	/** Read lazily: from the storage in the current workspace, from the git remote on disk elsewhere. */
	getSource: () => Promise<CatalogSource | null>;
};

export type CatalogMatcher = (candidate: CatalogCandidate) => boolean | Promise<boolean>;

export type WorkspaceManagerEvents = Event<"workspace-changed", { workspace: Workspace }>;

const workspaceConfigFilename = new Path(WORKSPACE_CONFIG_FILENAME);
const DEFAULT_WORKSPACE_NAME = "workspace.default-name";
const DEFAULT_WORKSPACE_ICON = "layers";
const LATEST_WORKSPACE_KEY = "latest-workspace";

export default class WorkspaceManager {
	private _current: Workspace;
	private _workspaces: Map<WorkspacePath, WorkspaceConfigWithCatalogs> = new Map();
	private _rules: CatalogChangedCallback[] = [];
	private _fsRules: CatalogFsChangedCallback[] = [];
	private _addingRules: CatalogAddedCallback[] = [];
	private _removingRules: CatalogRemovedCallback[] = [];
	private _events = createEventEmitter<WorkspaceManagerEvents>();
	private _repositorySubscription: UnsubscribeToken;
	private _workspaceSubscriptions: { workspace: Workspace; tokens: UnsubscribeToken[] };

	constructor(
		private _makeFileProvider: FSFileProviderFactory,
		private _callback: FSCreatedCallback,
		private _onInit: WorkspaceInitCallback,
		private _rp: RepositoryProvider,
		private _config: AppConfig,
		private _workspacesConfig: YamlFileConfig<WorkspaceManagerConfig>,
	) {
		this._repositorySubscription = this._rp.events.on("before-connect-repository", ({ catalog }) => {
			void this._current?.events.emit("before-connect-repository", { catalog });
		});
	}

	get events() {
		return this._events;
	}

	@trace({ level: Level.Important })
	async getUnintializedWorkspaces() {
		const current = this.maybeCurrent()?.path();
		if (!current) return [];

		const workspaces = Array.from(this._workspaces.keys() || []).filter((w) => w !== current);

		return await workspaces.mapAsync(async (w) => {
			return await this.getUnintializedWorkspace(w);
		});
	}

	@trace({ level: Level.Important })
	async getUnintializedWorkspace(path: WorkspacePath) {
		// Enumerating workspaces scans each one's catalogs; a single unreadable directory must not
		// take the whole switcher down with raw rustcall text.
		return await this._nameRefusals(path, () =>
			UnintializedWorkspace.init({
				path,
				fs: new FileStructure(
					this._makeFileProvider(path),
					this._config.isReadOnly,
					Array.from(this._workspaces.keys()),
				),
				rp: this._rp,
			}),
		);
	}

	@trace({ level: Level.Important })
	async setWorkspace(path: WorkspacePath) {
		if (!path) throw new Error(`Invalid workspace path ${path}`);
		const { config: init } = this._workspaces.get(path);
		if (!init) throw new Error(`There is no workspace with id '${path}'`);

		await watchWorkspace(path);

		// The guard covers the catalog scan, not just the root probe: `exists` on a directory that
		// is present but unreadable answers `true`, so `createRootPathIfNeed` returns without
		// touching anything and the refusal lands inside `Workspace.init`.
		await this._nameRefusals(path, async () => {
			const fp = this._makeFileProvider(path);
			await fp.createRootPathIfNeed();
			const fs = new FileStructure(fp, this._config.isReadOnly, Array.from(this._workspaces.keys()));
			this._callback(fs);

			const workspaceConfig = {
				fs,
				rp: this._rp,
				path,
				config: init,
				assets: this._createWorkspaceAssets(path, init),
				appConfig: this._config,
				onInit: (workspace) => this._onInit?.(workspace),
			};

			const workspaceClass = await this._getWorkspaceClass(init.inner());
			switch (workspaceClass) {
				case "enterprise":
					this._current = await EnterpriseWorkspace.init(workspaceConfig);
					break;
				case "enterpriseCloud":
					this._current = await GesCloudWorkspace.init(workspaceConfig);
					break;
				default:
					this._current = await Workspace.init(workspaceConfig);
			}
		});

		this._bindWorkspaceEvents(this._current);

		const latest = this._getLatestWorkspace();
		this._setLatestWorkspace(this._current.path());

		if (latest !== this._current.path()) {
			await this.saveWorkspaces();
		}

		if (!this._config.isReadOnly) this._sweepLeftovers();
		await this._events.emit("workspace-changed", { workspace: this._current });
	}

	private _bindWorkspaceEvents(workspace: Workspace) {
		this._unbindWorkspaceEvents();
		const tokens = [
			workspace.events.on("catalog-changed", (catalog) => {
				this._rules.forEach((fn) => fn(catalog));
			}),
			workspace.events.on("catalog-fs-changed", (change) => {
				this._fsRules.forEach((fn) => fn(change));
			}),
			workspace.events.on("add-catalog", (catalog) => {
				const current = this._workspaces.get(workspace.path());
				this._addingRules.forEach((fn) => fn(catalog));
				if (!current || current.catalogNames.includes(catalog.catalog.name)) return;
				current.catalogNames.push(catalog.catalog.name);
			}),
			workspace.events.on("remove-catalog", (catalog) => {
				const current = this._workspaces.get(workspace.path());
				this._removingRules.forEach((fn) => fn(catalog));
				if (!current) return;
				current.catalogNames = current.catalogNames.filter((name) => name !== catalog.name);
			}),
		];
		this._workspaceSubscriptions = { workspace, tokens };
	}

	private _unbindWorkspaceEvents() {
		const subscription = this._workspaceSubscriptions;
		if (!subscription) return;
		for (const token of subscription.tokens) subscription.workspace.events.off(token);
		this._workspaceSubscriptions = undefined;
	}

	private _sweepLeftovers() {
		const fp = this._current.getFileProvider();
		const trash = new ResourceTrash(fp);
		void traced("resource-trash-sweep", { level: Level.Internal }, () => trash.sweep()).catch(() => undefined);
		void traced("write-parts-sweep", { level: Level.Internal }, () => sweepStaleParts(fp)).catch(() => undefined);
		void traced("move-copies-sweep", { level: Level.Internal }, () => sweepStaleCopies(fp)).catch(() => undefined);
	}

	@trace({ level: Level.Important })
	async readWorkspaces(): Promise<void> {
		await Promise.all(this._workspacesConfig.get("workspaces")?.map((w) => this.addWorkspace(w)) ?? []);

		if (
			this._config.paths.root &&
			!Array.from(this._workspaces.keys()).find((path) => path === this._config.paths.root.value)
		)
			await this._importWorkspaceFromRootPath();

		this._removeInvalidWorkspaces();

		if (!this._workspacesConfig.get("workspaces") || this._workspacesConfig.get("workspaces").length === 0) {
			if (getExecutingEnvironment() === "tauri") return;
			await this._createDefaultWorkspace();
		}

		const latest = this._getLatestWorkspace();
		const path = this._workspaces.get(latest) ? latest : this.workspaces()[0].path;

		path && (await this.setWorkspace(path));
	}

	@trace({ level: Level.Important })
	async addWorkspace(
		path: WorkspacePath,
		config?: WorkspaceConfig,
		create = false,
		skipIfNoDirs = false,
	): Promise<WorkspacePath> {
		if (!path || typeof path !== "string") throw new WorkspaceMissingPath(config?.name);

		return this._nameRefusals(path, async () => {
			const fp = this._makeFileProvider(path);

			if (!(await fp.isRootPathExists())) {
				if (!create) return;
				await fp.createRootPathIfNeed();
			}

			if (skipIfNoDirs && (await fp.readdir(Path.empty)).length === 0) return;

			const yaml = await this._readWorkspace(fp, config);

			this._workspaces.set(path, yaml);

			return path;
		});
	}

	async currentOrDefault() {
		if (this.maybeCurrent()) return this.maybeCurrent();
		if (!this.workspaces()?.[0]?.path) await this._createDefaultWorkspace();
		await this.setWorkspace(this.workspaces()[0].path);
		return this.maybeCurrent();
	}

	getWorkspaceConfig(path: WorkspacePath) {
		return this._workspaces.get(path);
	}

	getWorkspaceAssets(path: WorkspacePath): WorkspaceAssets | null {
		if (!path || path === this._current?.path()) {
			if (this.hasWorkspace()) return this._current.getAssets();
			return null;
		}

		const workspace = this._workspaces.get(path);
		if (!workspace)
			throw new DefaultError(
				t("errors.workspace-path-not-found", { path }),
				// Known paths expose the usual culprit: a mismatch in separator or case.
				namedCause(
					"WorkspaceManager.getWorkspaceAssets",
					`no workspace at '${path}'; known: ${Array.from(this._workspaces.keys()).join(", ") || "<none>"}`,
				),
				{
					messageTemplate: { key: "errors.workspace-path-not-found", values: { path } },
					titleTemplate: { key: "errors.workspace-path-not-found-title", values: {} },
				},
			);
		return this._createWorkspaceAssets(path, workspace.config);
	}

	@trace({ level: Level.Important })
	async saveWorkspaces() {
		this._workspacesConfig.set("workspaces", Array.from(this._workspaces.keys()));
		await this._workspacesConfig.save();
	}

	@trace({ level: Level.Important })
	async removeWorkspace(path: WorkspacePath) {
		const fp = this._makeFileProvider(path);
		if (getExecutingEnvironment() === "web") await fp.delete(Path.empty);
		this._workspaces.delete(path);
		await this.saveWorkspaces();
		if (this._current?.path() !== path) return;

		this._unbindWorkspaceEvents();
		this._current = null;
		const next = this.workspaces()[0]?.path;
		if (next) await this.setWorkspace(next);
	}

	defaultPath() {
		return this._config.paths.default;
	}

	setDefaultPath(path: Path) {
		this._config.paths.default = path;
	}

	workspaces(): ClientWorkspaceConfig[] {
		return Array.from(this._workspaces.entries())
			.map(([path, val]) => {
				const config = val.config.inner();
				if (!config.settings) return { path, ...config };
				return { path, ...config, settings: filterWorkspaceSettings(config.settings) };
			})
			.sort((a, b) =>
				a.name.localeCompare(b.name, undefined, {
					sensitivity: "variant",
					ignorePunctuation: true,
				}),
			);
	}

	hasWorkspace() {
		return !!this._current;
	}

	@trace({ level: Level.Important })
	async getCatalogOrFindAtAnyWorkspace(catalogName: string, matches: CatalogMatcher = () => true): Promise<Catalog> {
		const current = this.maybeCurrent();

		if (!current) return null;
		const currentPath = current.path();
		const catalog = await current.getContextlessCatalog(catalogName);
		const currentWorkspace = { path: currentPath, config: await current.config() };
		if (catalog && (await matches({ workspace: currentWorkspace, getSource: () => getCatalogSource(catalog) })))
			return catalog;

		if (current instanceof GesCloudWorkspace) return null;

		for (const [path, { catalogNames, config }] of this._workspaces.entries()) {
			if (path === currentPath || !catalogNames.includes(catalogName)) continue;
			if (config.inner().enterpriseCloud?.url) continue;

			// Checked without opening the workspace: `setWorkspace` is a full switch (catalog scan, saved config,
			// `workspace-changed`), so it happens only for the catalog that matched.
			const getSource = () => this._readCatalogSource(path, catalogName);
			if (!(await matches({ workspace: { path, config: config.inner() }, getSource }))) continue;

			await this.setWorkspace(path);
			const found = await this.current().getContextlessCatalog(catalogName);
			if (found) return found;
		}

		if (this.current().path() !== currentPath) await this.setWorkspace(currentPath);
		return null;
	}

	private _readCatalogSource(path: WorkspacePath, catalogName: string) {
		return readCatalogSource(this._makeFileProvider(path), catalogName);
	}

	maybeCurrent() {
		return this._current;
	}

	current() {
		if (!this._current) throw new NoActiveWorkspace();
		return this.maybeCurrent();
	}

	onCatalogChange(callback: CatalogChangedCallback) {
		this._rules.push(callback);
	}

	/** Files of a catalog changed on disk, outside the app; on the desktop, where a native watcher sees them. */
	onCatalogFsChange(callback: CatalogFsChangedCallback) {
		this._fsRules.push(callback);
	}

	onCatalogAdd(callback: CatalogAddedCallback) {
		this._addingRules.push(callback);
	}

	onCatalogRemove(callback: CatalogRemovedCallback) {
		this._removingRules.push(callback);
	}

	private async _getWorkspaceClass(config: WorkspaceConfig) {
		// post-migration: enterprise endpoint moved from `gesUrl` to `endpoint`;
		// check both so pre-migration callers (e.g. enterprise sync) still work.
		const ent = config.enterprise as (typeof config.enterprise & { endpoint?: string }) | undefined;
		if (ent?.endpoint || ent?.gesUrl) return "enterprise";
		if (config.enterpriseCloud?.url) return "enterpriseCloud";
		return "workspace";
	}

	private async _readWorkspace(fp: FileProvider, config?: WorkspaceConfig): Promise<WorkspaceConfigWithCatalogs> {
		// Legacy `services` / `webEditorUrl` from the init config must be seeded here:
		// migrateWorkspaceConfig (below) folds them into `settings.services`, and the
		// enterprise config sync still reads/writes the legacy shape. Dropping them
		// would silently lose per-workspace service overrides passed to workspace/create.
		const yaml = await YamlFileConfig.readFromFile(fp, workspaceConfigFilename, {
			name: config?.name || t(DEFAULT_WORKSPACE_NAME),
			icon: config?.icon || DEFAULT_WORKSPACE_ICON,
			webEditorUrl: config?.webEditorUrl ?? null,
			groups: config?.groups ?? null,
			sections: config?.sections ?? null,
			personalSections: config?.personalSections ?? null,
			layout: config?.layout ?? null,
			enterprise: {
				gesUrl: config?.enterprise?.gesUrl ?? null,
				lastUpdateDate: config?.enterprise?.lastUpdateDate ?? null,
				refreshInterval: config?.enterprise?.refreshInterval ?? null,
			},
			enterpriseCloud: {
				url: config?.enterpriseCloud?.url ?? null,
			},
			git: {
				lfs: config?.git?.lfs ?? undefined,
			},
			services: config?.services ?? undefined,
			settings: config?.settings ?? undefined,
			toolsRepository: config?.toolsRepository ?? undefined,
			errorCheck: config?.errorCheck ?? undefined,
		});

		await migrateWorkspaceConfig(yaml);

		const name = yaml.get("name");
		yaml.set(
			"name",
			uniqueName(
				name || t(DEFAULT_WORKSPACE_NAME),
				this.workspaces().map((w) => w.name),
				"",
				" ",
			),
		);

		// App-level service defaults come from SettingsResolver's env layer and are
		// never copied into workspace yaml (the pre-settings writeback of
		// this._config.services is gone on purpose) — only explicit init overrides
		// are seeded above.
		if (yaml.get("name") !== name) await yaml.save();

		const catalogNames = await FileStructure.getCatalogDirs(fp);
		return { catalogNames: catalogNames.map((i) => i.name), config: yaml };
	}

	private _removeInvalidWorkspaces() {
		for (const path of this._workspacesConfig.get("workspaces") ?? []) {
			if (!this._workspaces.get(path))
				this._workspacesConfig.set(
					"workspaces",
					[...this._workspacesConfig.inner().workspaces]?.filter((p) => p !== path),
				);
		}
	}

	/**
	 * A directory the OS refuses to open is not a directory that is missing, and the difference has
	 * to survive: "missing" is an offer to create it, "refused" is an offer to grant access. Wraps a
	 * whole operation rather than a single probe — the refusal lands wherever the workspace first
	 * touches the disk, on the directory listing or on `workspace.yaml` inside it, and an unwrapped
	 * one reaches the user as raw rustcall text. Everything else propagates untouched.
	 */
	private async _nameRefusals<T>(path: WorkspacePath, operation: () => Promise<T>): Promise<T> {
		try {
			return await operation();
		} catch (e) {
			if (!isPermissionDenied(e)) throw e;
			throw new WorkspaceAccessDenied(path, e as Error);
		}
	}

	private async _importWorkspaceFromRootPath() {
		const init = {
			name: t(DEFAULT_WORKSPACE_NAME),
			icon: DEFAULT_WORKSPACE_ICON,
		};
		const path = this._config.paths.root.value;
		const rootFp = this._makeFileProvider(path);

		const usable = await this._nameRefusals(
			path,
			async () => (await rootFp.isRootPathExists()) && (await rootFp.readdir(Path.empty)).length > 0,
		);
		if (!usable) return false;

		await this.addWorkspace(path, init);
		await this.saveWorkspaces();
	}

	private async _createDefaultWorkspace() {
		const init = {
			name: t(DEFAULT_WORKSPACE_NAME),
			icon: DEFAULT_WORKSPACE_ICON,
		};

		const path = this._config.paths.default.value;
		await this.addWorkspace(path, init, true);
		await this.saveWorkspaces();
	}

	private _setLatestWorkspace(path: WorkspacePath) {
		this._workspacesConfig.set(LATEST_WORKSPACE_KEY, path);

		if (typeof window !== "undefined" && window.sessionStorage)
			window.sessionStorage.setItem(LATEST_WORKSPACE_KEY, path);

		if (getExecutingEnvironment() === "tauri") void resolveModule("setSessionData")(LATEST_WORKSPACE_KEY, path);
	}

	private _getLatestWorkspace(): WorkspacePath {
		const path = this._workspacesConfig.get(LATEST_WORKSPACE_KEY);

		if (typeof window !== "undefined" && window.sessionStorage)
			return window.sessionStorage.getItem(LATEST_WORKSPACE_KEY) || path;

		return path;
	}

	private _createWorkspaceAssets(path: WorkspacePath, config: YamlFileConfig<WorkspaceConfig>) {
		const isStatic = getExecutingEnvironment() === "static";
		const assetsDir = isStatic ? [getSiteDirectoryName(), ".gramax"] : [".workspace"];
		const assetsPath = new Path([path, ...assetsDir, "assets"]);
		return new WorkspaceAssets(this._makeFileProvider(assetsPath.value), config);
	}
}
