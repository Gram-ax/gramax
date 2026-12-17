import { getExecutingEnvironment } from "@app/resolveModule/env";
import type { UnsubscribeToken } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import type BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { OperationState } from "@core/Operations/Operation";
import type { ScopeNotReady } from "@ext/articleProvider/logic/ArticleScopes";
import { getGitErrorCode, getReadableErrorText } from "@ext/git/core/GitCommands/errors/logic/getGitErrorText";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import type Repository from "@ext/git/core/Repository/Repository";
import t from "@ext/localization/locale/translate";
import { addEvent, Level, traced } from "@ext/loggers/opentelemetry";
import type { CloneCatalogResult, Workspace } from "@ext/workspace/Workspace";
import { TOOLS_FOLDER, TOOLS_SCOPE } from "../model/constants";
import type { ToolsError, ToolsErrorKind, ToolsLinks, WorkspaceToolsState } from "../model/types";
import { withFolderLock } from "./folderLock";
import { inEveryLanguage } from "./inEveryLanguage";
import ToolsInvalidator from "./ToolsInvalidator";
import ToolsReader from "./ToolsReader";
import { type ToolsFailure, toolsFailure } from "./toolsErrorText";
import { originPathOf, type ToolsRepository } from "./toolsRepository";

export const SERVER_RETRY_MS = 5 * 60 * 1000;
export const RETRY_AFTER_FAILURE_MS = 5000;

const runtimes = new WeakMap<Workspace, ToolsRuntime>();
const watchedClones = new Set<string>();

/** Per workspace path, not repository: neither a re-init nor a path change may read or delete the folder mid-clone. */
type FolderGate = {
	cloning: Promise<void> | null;
	reloading: Promise<unknown> | null;
	reads: number;
	idle: (() => void)[];
};

/** Lets the reload's own clone run under the folder lock the reload already holds. */
export type FolderLease = { held: boolean };

/** Outlives a workspace init, so a re-init keeps the last clone's error; `runtime` is its latest user. */
type FolderState = {
	repositoryPath: string;
	gate: FolderGate;
	cloneStartedAt: number;
	failedAt: number;
	error: ToolsError | undefined;
	onDisk: boolean | null;
	runtime: WeakRef<ToolsRuntime> | null;
};

const gates = new Map<string, FolderGate>();
const folders = new Map<string, FolderState>();

const gateOf = (workspacePath: string): FolderGate => {
	let gate = gates.get(workspacePath);
	if (!gate) {
		gate = { cloning: null, reloading: null, reads: 0, idle: [] };
		gates.set(workspacePath, gate);
	}
	return gate;
};

const newFolderState = (workspacePath: string, repositoryPath: string): FolderState => ({
	repositoryPath,
	gate: gateOf(workspacePath),
	cloneStartedAt: 0,
	failedAt: 0,
	error: undefined,
	onDisk: null,
	runtime: null,
});

const folderStateOf = (workspacePath: string, repository: ToolsRepository): FolderState => {
	const repositoryPath = repository.path.toLowerCase();
	const known = folders.get(workspacePath);
	if (known?.repositoryPath === repositoryPath) return known;
	const state = newFolderState(workspacePath, repositoryPath);
	folders.set(workspacePath, state);
	return state;
};

/** Shared by the runtimes of every workspace init, so an error after a re-init never repeats one already shown. */
let errorSeq = 0;

const blocksTools = (error: ToolsError | undefined): boolean => !!error && error.kind !== "fetch";

const toolsError = (kind: ToolsErrorKind, failure: string | ToolsFailure): ToolsError => {
	const { message, code, details } = typeof failure === "string" ? { message: failure } : failure;
	return { kind, message, seq: ++errorSeq, ...(code ? { code } : {}), ...(details ? { details } : {}) };
};

const failIn = (folder: FolderState, kind: ToolsErrorKind, failure: string | ToolsFailure): void => {
	if (folder.error?.kind === "mismatch" && kind !== "mismatch") return;
	if (kind === "fetch" && blocksTools(folder.error)) return;
	folder.error = toolsError(kind, failure);
	if (!blocksTools(folder.error)) return;
	// Articles parsed while the tools were loading must now say that they failed.
	const invalidator = folder.runtime?.deref()?.invalidator;
	invalidator?.contentChanged();
	void invalidator?.settle();
};

const LOADING: ScopeNotReady = { state: "loading", text: inEveryLanguage("workspace-tools.fragment-loading") };
const FAILED: ScopeNotReady = { state: "failed", text: inEveryLanguage("workspace-tools.fragment-failed") };

const NO_LINKS: ToolsLinks = { catalog: null, fragments: null, templates: null };

type DiskState = { onDisk: boolean; unpublished: number; links: ToolsLinks };

type Watched = {
	repo: Repository;
	repoTokens: UnsubscribeToken[];
	catalog: Catalog | null;
	catalogTokens: UnsubscribeToken[];
};

export default class ToolsRuntime {
	readonly reader = new ToolsReader(this);
	readonly invalidator: ToolsInvalidator;
	onServerMissing: (() => void) | null = null;
	onBroken: (() => void) | null = null;

	private _repository: ToolsRepository | null = null;
	private _folder: FolderState;
	private _watched: Watched | null = null;
	private _scopeRegistered = false;
	private _noSource = false;

	private constructor(readonly workspace: Workspace) {
		this.invalidator = new ToolsInvalidator(workspace);
		this._folder = newFolderState(workspace.path(), "");
	}

	static of(workspace: Workspace): ToolsRuntime {
		let runtime = runtimes.get(workspace);
		if (!runtime) {
			runtime = new ToolsRuntime(workspace);
			runtimes.set(workspace, runtime);
		}
		return runtime;
	}

	static find(workspace: Workspace): ToolsRuntime | undefined {
		return runtimes.get(workspace);
	}

	get folder(): Path {
		return new Path(TOOLS_FOLDER);
	}

	get repository(): ToolsRepository | null {
		return this._repository;
	}

	set repository(repository: ToolsRepository | null) {
		const workspacePath = this.workspace.path();
		this._repository = repository;
		if (!repository) folders.delete(workspacePath);
		this._folder = repository ? folderStateOf(workspacePath, repository) : newFolderState(workspacePath, "");
		this._folder.runtime = new WeakRef(this);
	}

	get error(): ToolsError | undefined {
		return this._folder.error;
	}

	registerScope(): void {
		if (this._scopeRegistered) return;
		this._scopeRegistered = true;
		this.workspace.getFileStructure().articleScopes.register(TOOLS_SCOPE, {
			title: inEveryLanguage("workspace-tools.scope-title"),
			resolve: (type, id) => this.reader.resolve(type, id),
			resolveByPath: (type, path) => this.reader.resolveByPath(type, path),
			notReady: () => this._notReady(),
		});
	}

	private async _notReady(): Promise<ScopeNotReady | null> {
		if (!this.repository) return null;
		return await this.read(async () => {
			if (blocksTools(this._folder.error)) return FAILED;
			if (this.entry() && (await this.isOnDisk())) return null;
			return this._noSource ? FAILED : LOADING;
		}, LOADING);
	}

	entry(): BaseCatalog | undefined {
		return this.repository ? this.workspace.getAllCatalogs().get(this.repository.name) : undefined;
	}

	/** An init of the workspace during a clone marks the entry `isCloning` for good, and such an entry never loads. */
	async workingTree(): Promise<Catalog | null> {
		if (!this.repository || this.isBusy()) return null;
		const entry = this.entry();
		if (this.workspace.getFileStructure().isReadOnly && entry?.repo instanceof BrokenRepository)
			return entry.upgrade("catalog");
		if (entry?.props.isCloning) delete entry.props.isCloning;
		return (await this.workspace.getContextlessCatalog(this.repository.name)) ?? null;
	}

	isCloning(): boolean {
		return !!this._folder.gate.cloning || !!this._coreClone();
	}

	isBusy(): boolean {
		return this.isCloning() || !!this._folder.gate.reloading;
	}

	failedRecently(): boolean {
		return this._folder.error?.kind === "clone" && Date.now() - this._folder.failedAt < RETRY_AFTER_FAILURE_MS;
	}

	/** Every folder read goes through here: a git read of a half-made repository breaks the clone making it. */
	async read<T>(read: () => Promise<T>, busy: T): Promise<T> {
		if (this.isBusy()) return busy;
		const { gate } = this._folder;
		gate.reads++;
		try {
			return await read();
		} finally {
			gate.reads--;
			if (!gate.reads) for (const resolve of gate.idle.splice(0)) resolve();
		}
	}

	/** Finding a repository here ends a failed clone's error: another tab or window cloned since. */
	async isOnDisk(): Promise<boolean> {
		const folder = this._folder;
		folder.onDisk ??= await this._holdsRepository();
		if (folder.onDisk && folder.error?.kind === "clone") folder.error = undefined;
		return folder.onDisk;
	}

	forgetDisk(): void {
		this._folder.onDisk = null;
	}

	fail(kind: ToolsErrorKind, failure: string | ToolsFailure): void {
		failIn(this._folder, kind, failure);
	}

	failOnce(kind: ToolsErrorKind, failure: string | ToolsFailure): void {
		if (this._folder.error?.kind !== kind) this.fail(kind, failure);
	}

	clearError(kind?: ToolsErrorKind): void {
		const folder = this._folder;
		if (!kind || folder.error?.kind === kind) folder.error = undefined;
	}

	refusal(failure: ToolsFailure): ToolsError {
		return toolsError("reload", failure);
	}

	/** Without a GES source to clone with, the tools never come: fragments waiting for them fail, not load. */
	sourceFound(found: boolean): void {
		if (this._noSource === !found) return;
		this._noSource = !found;
		this.invalidator.contentChanged();
		void this.invalidator.settle();
	}

	missing(): void {
		if (!this._clonedLately()) this.onServerMissing?.();
	}

	/** Takes the place of a failed read's error, which no read of a broken repository would clear, and then keeps its `seq`. */
	broken(): void {
		const message = t("workspace-tools.error-broken");
		if (this._folder.error?.message !== message) this.fail("read", message);
		if (!this._clonedLately()) this.onBroken?.();
	}

	/** While a reload runs, only its own clone proceeds: the reload clones by itself and holds the lock. */
	async clone(
		start: () => Promise<CloneCatalogResult>,
		quiet: () => boolean = () => false,
		lease?: FolderLease,
	): Promise<void> {
		const { gate } = this._folder;
		const leased = !!lease?.held;
		if (!leased && gate.reloading) return;
		const run = () => this._clone(start, quiet);
		gate.cloning ??= this._afterReads(() => (leased ? run() : withFolderLock(this.workspace.path(), run))).finally(
			() => {
				gate.cloning = null;
			},
		);
		await gate.cloning;
	}

	async cloneSettled(): Promise<void> {
		await this._folder.gate.cloning;
		const clone = this._coreClone();
		if (clone) await new Promise<void>((resolve) => this.workspace.onCloneSettled(clone, () => resolve()));
	}

	// A reload that comes while one runs takes its answer instead of deleting the folder under its clone, and no
	// read touches the folder while `run` counts. A clone under way ends first: it may be waiting for the lock.
	async reloadOnce<T>(run: (lease: FolderLease) => Promise<T>): Promise<T> {
		const { gate } = this._folder;
		gate.reloading ??= this._afterReads(async () => {
			await this.cloneSettled();
			return await withFolderLock(this.workspace.path(), async () => {
				const lease: FolderLease = { held: true };
				try {
					return await run(lease);
				} finally {
					lease.held = false;
				}
			});
		}).finally(() => {
			gate.reloading = null;
		});
		return (await gate.reloading) as T;
	}

	async reloadSettled(): Promise<void> {
		await this._folder.gate.reloading;
	}

	watch(catalog: BaseCatalog): void {
		const previous = this._watched?.repo;
		this.unwatch();
		if (previous && previous !== catalog.repo) this.invalidatePublished(previous);

		const loaded = catalog.upgrade("catalog");
		const watched: Watched = { repo: catalog.repo, repoTokens: [], catalog: loaded, catalogTokens: [] };
		this._watched = watched;
		this._watchRepository(watched);
		if (loaded)
			watched.catalogTokens.push(loaded.events.on("repository-set", () => this._onRepositorySet(watched)));
	}

	isWatchingLoadedCatalog(): boolean {
		return !!this._watched?.catalog;
	}

	unwatch(): void {
		const watched = this._watched;
		if (!watched) return;
		for (const token of watched.repoTokens) watched.repo.events.off(token);
		for (const token of watched.catalogTokens) watched.catalog.events.off(token);
		this._watched = null;
	}

	async checkPublished(repo: Repository): Promise<void> {
		if (!(await this.reader.publishedMoved(repo))) return;
		this.invalidatePublished(repo);
		this.contentChanged();
	}

	invalidatePublished(repo: Repository): void {
		this.reader.invalidate(repo);
	}

	contentChanged(): void {
		this.reader.reset();
		this.invalidator.contentChanged();
	}

	async state(): Promise<WorkspaceToolsState> {
		const repository = this.repository;
		if (!repository) return { enabled: false };

		const disk = await this.read(() => this._readDisk(), null);
		const { error } = this._folder;
		const failed = blocksTools(error);
		return {
			enabled: true,
			catalogName: repository.name,
			status: !disk ? "cloning" : failed ? "error" : disk.onDisk ? "ready" : "absent",
			onDisk: !!disk?.onDisk,
			unpublished: disk?.unpublished ?? 0,
			...(error ? { error } : {}),
			...(this._noSource && !disk?.onDisk ? { noSource: true as const } : {}),
			links: disk?.links ?? NO_LINKS,
		};
	}

	private async _readDisk(): Promise<DiskState> {
		if (!this.entry() || !(await this.isOnDisk())) return { onDisk: false, unpublished: 0, links: NO_LINKS };
		await this.reader.probe();
		return { onDisk: true, unpublished: await this.reader.unpublished(), links: await this.reader.links() };
	}

	private _coreClone(): OperationState | null {
		const clone = this.workspace.goingCloneAt(this.folder);
		if (!clone || watchedClones.has(clone.id)) return clone;
		watchedClones.add(clone.id);
		this.workspace.onCloneSettled(clone, () => {
			watchedClones.delete(clone.id);
			this.forgetDisk();
			this.contentChanged();
		});
		return clone;
	}

	/** Takes up a repository another tab or window cloned here, unless it is of the workspace's previous path. */
	private async _takeUp(folder: FolderState): Promise<void> {
		let origin: string | null = null;
		try {
			origin = await originPathOf(new GitStorage(this.folder, this.workspace.getFileProvider().default()));
		} catch (e) {
			addEvent("workspace-tools-origin-unknown", Level.Internal, { error: String(e) });
		}
		if (origin !== null && origin.toLowerCase() !== folder.repositoryPath) {
			failIn(folder, "mismatch", t("workspace-tools.error-mismatch"));
			return;
		}
		if (folder.error?.kind === "clone") folder.error = undefined;
		this.contentChanged();
	}

	private _clonedLately(): boolean {
		const folder = this._folder;
		return !!folder.gate.cloning || Date.now() - folder.cloneStartedAt < SERVER_RETRY_MS;
	}

	private async _holdsRepository(): Promise<boolean> {
		const fp = this.workspace.getFileProvider();
		try {
			return (await fp.exists(this.folder)) && (await GitStorage.isInit(fp.default(), this.folder));
		} catch {
			return false;
		}
	}

	private async _afterReads<T>(run: () => Promise<T>): Promise<T> {
		const { gate } = this._folder;
		if (gate.reads) await new Promise<void>((resolve) => gate.idle.push(resolve));
		return await run();
	}

	/** May outlive its init or path: its result goes to the folder it began in and that folder's current runtime. */
	private async _clone(start: () => Promise<CloneCatalogResult>, quiet: () => boolean): Promise<void> {
		const folder = this._folder;
		// Another tab or window may have cloned while this one waited for the folder.
		folder.onDisk = null;
		if (await this._holdsRepository()) {
			await this._takeUp(folder);
			return;
		}
		folder.cloneStartedAt = Date.now();
		await traced("workspace-tools-clone", { level: Level.Important }, async () => {
			let result: CloneCatalogResult;
			try {
				result = await start();
			} catch (e) {
				result = {
					ok: false,
					error: getReadableErrorText(e, t("git.clone.error.cannot-clone")),
					code: getGitErrorCode(e),
				};
			}

			const current = folder.runtime?.deref();
			const runtimes = current && current !== this ? [this, current] : [this];
			folder.onDisk = null;
			for (const runtime of runtimes) runtime.forgetDisk();
			if ("error" in result) {
				const isQuiet = quiet();
				addEvent("failed", Level.Important, {
					environment: getExecutingEnvironment(),
					error: result.error,
					quiet: isQuiet,
				});
				if (!isQuiet) failIn(folder, "clone", toolsFailure(result.error, result.code));
				folder.failedAt = Date.now();
				return;
			}
			if (folder.error?.kind === "clone") folder.error = undefined;
			for (const runtime of runtimes) runtime.contentChanged();
		});
	}

	private _watchRepository(watched: Watched): void {
		const { repo } = watched;
		watched.repoTokens.push(
			repo.events.on("fetch", async ({ error, code }) => {
				if (error) this.fail("fetch", toolsFailure(error, code));
				else this.clearError("fetch");
				await this.checkPublished(repo);
			}),
			repo.events.on("publish", () => {
				this.invalidatePublished(repo);
				this.contentChanged();
			}),
			repo.events.on("sync", () => {
				this.invalidatePublished(repo);
				this.contentChanged();
			}),
		);
	}

	private _onRepositorySet(watched: Watched): void {
		const catalog = watched.catalog;
		if (this._watched !== watched || catalog.repo === watched.repo) return;
		this.watch(catalog);
		this.contentChanged();
	}
}
