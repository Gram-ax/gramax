import { getExecutingEnvironment } from "@app/resolveModule/env";
import type { UnsubscribeToken } from "@core/Event/EventEmitter";
import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type CatalogEntry from "@core/FileStructue/Catalog/CatalogEntry";
import type GitStorage from "@ext/git/core/GitStorage/GitStorage";
import t from "@ext/localization/locale/translate";
import { addEvent, Level, traced } from "@ext/loggers/opentelemetry";
import type { FsEventDto } from "@ext/Watchers/FsEvent";
import type { CatalogFsChanged, Workspace } from "@ext/workspace/Workspace";
import { GROUP_FOLDER, TOOLS_FOLDER } from "../model/constants";
import { cloneOnServer, ensureOnServer, probeServerSource } from "./ensureTools";
import { reloadTools } from "./reloadTools";
import ToolsRuntime from "./ToolsRuntime";
import { toolsBehavior } from "./toolsBehavior";
import { isSameToolsRepository, originPathOf, parseToolsRepository, type ToolsRepository } from "./toolsRepository";

const GROUP_FOLDERS = Object.values(GROUP_FOLDER).map((folder) => `${TOOLS_FOLDER}/${folder}`);

const isInGroup = (path: string) => GROUP_FOLDERS.some((folder) => path === folder || path.startsWith(`${folder}/`));

const touchesGroups = (event: FsEventDto): boolean => {
	if (event.kind.type === "rescan") return true;
	const paths = event.kind.type === "renamed" ? [event.relPath, event.kind.from] : [event.relPath];
	return paths.some(isInGroup);
};

/** Registers the tools scope in every workspace, so a workspace without tools still names them in its errors. */
export default class WorkspaceToolsHandler implements EventHandlerCollection {
	private _tokens: UnsubscribeToken[] = [];
	private _runtime: ToolsRuntime;

	constructor(private readonly _workspace: Workspace) {}

	mount(): void {
		this._runtime = ToolsRuntime.of(this._workspace);
		if (getExecutingEnvironment() === "docportal")
			this._runtime.onServerMissing = () => void this._ensureOnServer();
		this._runtime.onBroken = () => this._onBroken();

		const events = this._workspace.events;
		this._tokens.push(
			events.on("on-entries-read", ({ mutableEntries }) => this._onEntriesRead(mutableEntries)),
			events.on("initialized", () => this._onInitialized()),
			events.on("config-updated", () => this._onConfigUpdated()),
			events.on("add-catalog", ({ catalog }) => this._onAddCatalog(catalog)),
			events.on("remove-catalog", ({ name }) => this._onRemoveCatalog(name)),
			events.on("catalog-fs-changed", (change) => this._onFsChanged(change)),
			events.on("sync", ({ catalog }) => this._onGitOperation(catalog)),
			events.on("checkout", ({ catalog }) => this._onGitOperation(catalog)),
			events.on("merge", ({ catalog }) => this._onGitOperation(catalog)),
			events.on("reset", ({ catalog }) => this._onGitOperation(catalog)),
		);
	}

	private _configuredRepository(): ToolsRepository | null {
		return parseToolsRepository(this._workspace.yaml().get("toolsRepository"));
	}

	private _isTools(name: string): boolean {
		return !!this._runtime.repository && this._runtime.repository.name === name;
	}

	private async _onEntriesRead(mutableEntries: { entries: CatalogEntry[] }): Promise<void> {
		this._runtime.registerScope();
		const repository = this._configuredRepository();
		if (repository) await this._register(mutableEntries, repository);
	}

	private async _register(mutableEntries: { entries: CatalogEntry[] }, repository: ToolsRepository): Promise<void> {
		this._workspace.reserveCatalogName(repository.name, () => t("workspace-tools.reserved-name"));
		await this._workspace.registerCatalog(mutableEntries, {
			path: this._runtime.folder,
			name: repository.name,
			behavior: toolsBehavior,
		});
		this._runtime.repository = repository;
		this._runtime.forgetDisk();
	}

	private _onInitialized(): void {
		const entry = this._runtime.entry();
		if (!entry) return;
		this._runtime.watch(entry);
		void this._whenIdle(() => this._checkOrigin());
		if (getExecutingEnvironment() === "docportal") void this._ensureOnServer();
	}

	private _onConfigUpdated(): Promise<void> {
		return traced("workspace-tools-config-updated", { level: Level.Important }, () => this._applyConfig()).catch(
			() => undefined,
		);
	}

	private async _applyConfig(): Promise<void> {
		const runtime = this._runtime;
		const repository = this._configuredRepository();
		const previous = runtime.repository;
		if (isSameToolsRepository(previous, repository)) return;

		if (previous) {
			await this._workspace.unregisterCatalog(runtime.folder);
			this._workspace.unreserveCatalogName(previous.name);
		}
		runtime.repository = null;
		runtime.clearError();
		runtime.contentChanged();
		if (!repository) return;

		await this._register({ entries: [] }, repository);
		const entry = runtime.entry();
		if (entry) runtime.watch(entry);

		// A clone of the previous path may still run: what the folder holds is known once it is over.
		if (runtime.isBusy()) void this._whenIdle(() => this._checkFolder());
		else await this._checkFolder();
	}

	private async _checkFolder(): Promise<void> {
		const runtime = this._runtime;
		const onDisk = await runtime.read(() => runtime.isOnDisk(), null);
		if (onDisk) await this._checkOrigin();
		else if (onDisk === false && getExecutingEnvironment() === "docportal") void this._ensureOnServer();
	}

	private async _whenIdle(run: () => Promise<void>): Promise<void> {
		const runtime = this._runtime;
		while (runtime.isBusy()) {
			await runtime.reloadSettled();
			await runtime.cloneSettled();
		}
		await run();
	}

	/** A catalog read again may hold new content; its first load holds what was already read from its entry. */
	private _onAddCatalog(catalog: Catalog): void {
		if (!this._isTools(catalog.name)) return;
		const isReread = this._runtime.isWatchingLoadedCatalog();
		this._runtime.invalidatePublished(catalog.repo);
		this._runtime.watch(catalog);
		this._runtime.forgetDisk();
		if (isReread) this._runtime.contentChanged();
	}

	private _onRemoveCatalog(name: string): void {
		if (!this._isTools(name)) return;
		this._runtime.unwatch();
		this._runtime.forgetDisk();
		this._runtime.contentChanged();
	}

	private _onFsChanged({ catalogName, events }: CatalogFsChanged): void {
		if (!this._isTools(catalogName)) return;
		this._runtime.forgetDisk();
		if (events.some(touchesGroups)) this._runtime.contentChanged();
	}

	/** On the web, git writes raise no fs events, so the cached status would outlive them. */
	private _onGitOperation(catalog: Catalog): void {
		if (!this._isTools(catalog.name)) return;
		catalog.repo.resetCachedStatus();
		this._runtime.invalidatePublished(catalog.repo);
		this._runtime.contentChanged();
	}

	private _ensureOnServer(): Promise<void> {
		return traced("workspace-tools-ensure-on-server", { level: Level.Important }, async () => {
			try {
				await ensureOnServer(this._runtime);
			} catch (e) {
				addEvent("failed", Level.Important, { error: String(e) });
			}
		});
	}

	private _onBroken(): void {
		if (getExecutingEnvironment() === "docportal") void this._reloadOnServer();
	}

	/** The server keeps no unpublished work: it reloads a broken or wrong repository without asking. */
	private async _reloadOnServer(): Promise<void> {
		if (probeServerSource(this._runtime)) return;
		return traced("workspace-tools-reload-on-server", { level: Level.Important }, async () => {
			try {
				await reloadTools(this._runtime, {
					clone: (lease) => cloneOnServer(this._runtime, lease),
					force: true,
				});
			} catch (e) {
				addEvent("failed", Level.Important, { error: String(e) });
			}
		});
	}

	private async _checkOrigin(): Promise<void> {
		const { repository } = this._runtime;
		const storage = this._runtime.entry()?.repo.storage as GitStorage | undefined;
		try {
			if (!repository || !storage) return;
			const origin = await this._runtime.read(async () => {
				if (!(await this._runtime.isOnDisk())) return null;
				return await originPathOf(storage);
			}, null);
			if (origin === null || origin.toLowerCase() === repository.path.toLowerCase()) return;
			this._runtime.fail("mismatch", t("workspace-tools.error-mismatch"));
			if (getExecutingEnvironment() === "docportal") void this._reloadOnServer();
		} catch (e) {
			addEvent("workspace-tools-origin-unknown", Level.Internal, { error: String(e) });
		}
	}
}
