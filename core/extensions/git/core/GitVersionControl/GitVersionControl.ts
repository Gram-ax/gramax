import { createEventEmitter, type Event } from "@core/Event/EventEmitter";
import gitMergeConverter from "@ext/git/actions/MergeConflictHandler/logic/GitMergeConverter";
import type GitMergeResult from "@ext/git/actions/MergeConflictHandler/model/GitMergeResult";
import type { GitRevisionsFilter } from "@ext/git/actions/Revisions/model/GitRevisionsFilter";
import type {
	CommitAuthorInfo,
	CommitRangeInfo,
	ConfigValue,
	StashInfo,
} from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import type {
	DiffConfig,
	DiffTree2TreeInfo,
	GcOptions,
	LfsObjectFile,
	MergeMessageFormatOptions,
	MergeOptions,
	RefInfo,
	ResetOptions,
	StorageStats,
	TreeReadScope,
} from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type GitStash from "@ext/git/core/model/GitStash";
import type GitVersionData from "@ext/git/core/model/GitVersionData";
import WebStashCache from "@ext/git/core/WebStashCache/WebStashCache";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import type FileProvider from "../../../../logic/FileProvider/model/FileProvider";
import Path from "../../../../logic/FileProvider/Path/Path";
import type SourceData from "../../../storage/logic/SourceDataProvider/model/SourceData";
import { FileStatus } from "../../../Watchers/model/FileStatus";
import type { GitBranch } from "../GitBranch/GitBranch";
import { GitCommands } from "../GitCommands/GitCommands";
import GitWatcher from "../GitWatcher/GitWatcher";
import type { GitStatus } from "../GitWatcher/model/GitStatus";
import type GitSourceData from "../model/GitSourceData.schema";
import { GitVersion, type GitVersionRange } from "../model/GitVersion";

export type GitVersionControlEvents = Event<"files-changed", { items: GitStatus[]; versions?: GitVersionRange }> &
	// Destructive history/working-tree change (discard, branch delete) — distinct from "files-changed"
	// (which also fires on ordinary local edits) so peer-refresh only triggers on real git mutations.
	Event<"reset", { reason: "discard" | "restore"; paths: Path[] } | { reason: "delete-branch" }>;
export type GitVersionDataSet = {
	data: GitVersionData[];
	reachedFirstCommit: boolean;
};

export default class GitVersionControl {
	private _currentVersion: Promise<GitVersion>;
	private _currentBranch: Promise<GitBranch>;
	private _currentBranchName: Promise<string>;
	private _allBranches: Promise<GitBranch[]>;
	private _gitWatcher: GitWatcher;
	private _gitRepository: GitCommands;
	private _events = createEventEmitter<GitVersionControlEvents>();
	private _relativeToParentPath: Path;
	private _cachedStatus: { index: GitStatus[]; workdir: GitStatus[] } = { index: null, workdir: null };
	private _cachedDiff: Map<string, DiffTree2TreeInfo> = new Map();

	constructor(
		private _path: Path,
		private _fp: FileProvider,
		relativeToParentPath: Path = new Path(),
	) {
		this._relativeToParentPath = relativeToParentPath;
		this._gitRepository = new GitCommands(this._fp, this._path);
		this._gitWatcher = new GitWatcher(this);
		this._gitWatcher.watch(async ({ diff, versions }) => {
			await this.events.emit("files-changed", {
				items: diff.files.map((f) => ({ path: f.path, status: f.status })),
				versions,
			});
		});
	}
	isInit(): Promise<boolean> {
		return this._gitRepository.isInit();
	}

	isBare(): Promise<boolean> {
		return this._gitRepository.isBare();
	}

	static async init(fp: FileProvider, path: Path, userData: SourceData): Promise<GitVersionControl> {
		await new GitCommands(fp, path).init(userData);
		return new GitVersionControl(path, fp);
	}

	get events() {
		return this._events;
	}

	getCachedStatus(type: "index" | "workdir") {
		return this._cachedStatus[type];
	}

	getCachedDiff(key: string): DiffTree2TreeInfo {
		return this._cachedDiff.get(key);
	}

	resetCachedStatus() {
		this._cachedStatus = { index: null, workdir: null };
		this._cachedDiff.clear();
	}

	setCachedDiff(key: string, value: DiffTree2TreeInfo): void {
		this._cachedDiff.set(key, value);
	}

	getPath(): Path {
		return this._path;
	}

	get relativeToParentPath() {
		return this._relativeToParentPath;
	}

	getReferencesByGlob(patterns: string[]): Promise<RefInfo[]> {
		return this._gitRepository.getReferencesByGlob(patterns);
	}

	async getCurrentBranch(cached = true): Promise<GitBranch> {
		// eslint-disable-next-line @typescript-eslint/no-misused-promises
		if (!cached || !this._currentBranch) this._initCurrentBranch();
		return this._currentBranch;
	}

	getCurrentBranchName(cached = true): Promise<string> {
		// eslint-disable-next-line @typescript-eslint/no-misused-promises
		if (!cached || !this._currentBranchName) this._initCurrentBranchName();
		return this._currentBranchName;
	}

	async getAllBranches(): Promise<GitBranch[]> {
		// eslint-disable-next-line @typescript-eslint/no-misused-promises
		if (!this._allBranches) this._initAllBranches();
		return this._allBranches;
	}

	getBranch(branchName: string): Promise<GitBranch> {
		return this._gitRepository.getBranch(branchName);
	}

	async getCurrentVersion(): Promise<GitVersion> {
		// eslint-disable-next-line @typescript-eslint/no-misused-promises
		if (!this._currentVersion) this._initCurrentVersion();
		return this._currentVersion;
	}

	async showLastCommitContent(filePath: Path): Promise<string> {
		const { gitVersionControl, relativePath } = await this.getVersionControlByPath(filePath);
		const gitRepository = new GitCommands(this._fp, gitVersionControl.getPath());
		return gitRepository.showFileContent(relativePath);
	}

	async showFileContent(filePath: Path, revision: GitVersion): Promise<string> {
		return this._gitRepository.showFileContent(filePath, revision);
	}

	async createNewBranch(newBranchName: string) {
		await this._gitRepository.createNewBranch(newBranchName);
		this.update();
	}

	async deleteLocalBranch(branchName: string) {
		await this._gitRepository.deleteBranch(branchName, false);
		await this._events.emit("reset", { reason: "delete-branch" });
	}

	async stash(doAddBeforeStash = true): Promise<GitStash> {
		if (doAddBeforeStash) await this.add();

		// The mixed reset that used to stand here — against phantom conflicts, where a file is marked
		// conflicted while nothing actually conflicts — now happens inside the stash, and only when the
		// index really is conflicted (`crates/git/src/actions/stash.rs`). Resetting unconditionally
		// emptied the index of the very changes the stash is built from.
		const stash = await this._gitRepository.stash();
		if (stash) WebStashCache.setStashCache(this.getPath().value, stash.toString());
		return stash;
	}

	async applyStash(
		stashHash: GitStash,
		{
			restoreAfterStash = false,
			deleteAfterApply = true,
			againstIndex = false,
		}: { restoreAfterStash?: boolean; deleteAfterApply?: boolean; againstIndex?: boolean } = {
			restoreAfterStash: false,
			deleteAfterApply: true,
			againstIndex: false,
		},
	): Promise<GitMergeResult[]> {
		const gitMergeResult = gitMergeConverter(await this._gitRepository.applyStash(stashHash, againstIndex));
		if (restoreAfterStash) {
			const status = (await this.getChanges()).map((x) => x.path);
			await this.restore(true, status);
		}
		if (deleteAfterApply) await this.deleteStash(stashHash);
		return gitMergeResult;
	}

	async deleteStash(stashHash: GitStash): Promise<void> {
		await this._gitRepository.deleteStash(stashHash);
	}

	/** Every stash this repository holds, newest first. */
	async listStashes(): Promise<StashInfo[]> {
		return this._gitRepository.listStashes();
	}

	async stashParent(stashHash: GitStash): Promise<GitVersion> {
		return this._gitRepository.stashParent(stashHash);
	}

	async getHeadCommit(ref?: string | GitBranch | GitStash) {
		return this._gitRepository.getHeadCommit(ref?.toString());
	}

	async getCommitHash(ref?: string) {
		return this._gitRepository.getCommitHash(ref?.toString());
	}

	async getParentCommitHash(hash: GitVersion) {
		return this._gitRepository.getParentCommit(hash);
	}

	async resetBranches(): Promise<GitBranch[]> {
		this._initAllBranches();
		return this._allBranches;
	}

	async add(filePaths?: Path[], force = false): Promise<void> {
		return this._gitRepository.add(filePaths, force);
	}

	async discard(filePaths: Path[]): Promise<void> {
		const storagesAndItsFiles = await this._getVersionControlsAndItsFiles(filePaths);
		for (const [storage, paths] of Array.from(storagesAndItsFiles)) {
			const conflicted = new Set(
				(await storage.getChanges("index", false, true))
					.filter((entry) => entry.status === FileStatus.conflict)
					.map((entry) => entry.path.value),
			);
			const conflictedPaths = paths.filter((path) => conflicted.has(path.value));
			await storage.restore(true, paths);
			await storage.restore(false, paths);
			if (conflictedPaths.length) {
				await storage.add(conflictedPaths, true);
				await storage.restore(true, conflictedPaths);
			}
		}
		const items: GitStatus[] = filePaths.map((path) => ({ path, status: FileStatus.modified }));
		this.resetCachedStatus();
		await this._events.emit("files-changed", { items });
		await this._events.emit("reset", { paths: filePaths, reason: "discard" });
	}

	async readFile(filePath: Path, scope: TreeReadScope): Promise<ArrayBuffer> {
		return this._gitRepository.readFile(filePath, scope);
	}

	async fileExists(filePath: Path, scope: TreeReadScope): Promise<boolean> {
		return this._gitRepository.fileExists(filePath, scope);
	}

	/**
	 * Lays files taken from an older commit over the work tree, the way a person would by hand: through the
	 * file provider, so the index and the publish panel see them. A failed write puts the paths already
	 * touched back to HEAD — they were clean before, so HEAD is exactly what they held.
	 */
	async restoreFiles(writes: Map<string, Buffer>, deletes: Path[]): Promise<void> {
		const touched: Path[] = [];
		try {
			for (const [path, content] of writes) {
				touched.push(new Path(path));
				await this._fp.write(this._path.join(new Path(path)), content);
			}
			for (const path of deletes) {
				touched.push(path);
				await this._fp.delete(this._path.join(path));
			}
		} catch (error) {
			await this.discard(touched).catch((rollback) =>
				addEvent("restore-rollback-failed", Level.Important, { error: String(rollback) }),
			);
			throw error;
		}
		const items: GitStatus[] = touched.map((path) => ({ path, status: FileStatus.modified }));
		this.resetCachedStatus();
		await this._events.emit("files-changed", { items });
		await this._events.emit("reset", { paths: touched, reason: "restore" });
	}

	async checkChanges(oldVersion: GitVersion, newVersion: GitVersion): Promise<void> {
		await this._gitWatcher.checkChanges(oldVersion, newVersion);
	}

	async diff(opts: DiffConfig): Promise<DiffTree2TreeInfo> {
		return this._gitRepository.diff(opts);
	}

	async commit(
		message: string,
		userData: SourceData,
		parents?: (string | GitBranch)[],
		filesToPublish?: Path[],
	): Promise<void> {
		this.resetCachedStatus();
		await this._gitRepository.commit(message, userData, parents, filesToPublish);
	}

	async setHead(refname: string) {
		await this._gitRepository.setHead(refname);
		this.update();
	}

	async checkoutToBranch(data: GitSourceData, branch: GitBranch | string, force?: boolean) {
		await this._gitRepository.checkout(data, branch, { force });
		this.update();
	}

	async mergeBranch(data: GitSourceData, opts: MergeOptions): Promise<GitMergeResult[]> {
		return gitMergeConverter(await this._gitRepository.merge(data, opts));
	}

	getUpstreamRef(): Promise<string> {
		return this._gitRepository.getUpstreamRef();
	}

	async formatMergeMessage(data: SourceData, opts: MergeMessageFormatOptions): Promise<string> {
		return this._gitRepository.formatMergeMessage(data, opts);
	}

	async getChanges(
		type: "index" | "workdir" = "workdir",
		withStats = false,
		withArticleConflicts = type === "index",
	): Promise<GitStatus[]> {
		const res = await this._gitRepository.status(type, withStats, withArticleConflicts);
		if (type === "index") {
			this._cachedStatus.index = res;
		} else {
			this._cachedStatus.workdir = res;
		}
		return res;
	}

	async getFileStatus(filePath: Path): Promise<GitStatus> {
		return this._gitRepository.fileStatus(filePath);
	}

	// Drops the cached reads instead of starting new ones: a read nobody awaits fails unhandled once the
	// repository is gone, and the next getter reads the state as it is then anyway.
	update() {
		this._currentBranch = null;
		this._currentBranchName = null;
		this._allBranches = null;
		this._currentVersion = null;
	}

	async restoreRepositoryState(): Promise<void> {
		const parent = await this.getParentCommitHash(await this.getHeadCommit());
		await this.reset({ mode: "soft", head: parent });
	}

	async pullLfsObjects(data: GitSourceData, paths: Path[], checkout: boolean, scope?: TreeReadScope): Promise<void> {
		return await this._gitRepository.pullLfsObjects(data, paths, checkout, 0, scope);
	}

	async lfsObjectFile(data: GitSourceData, path: Path, scope?: TreeReadScope): Promise<LfsObjectFile | null> {
		return await this._gitRepository.lfsObjectFile(data, path, 0, scope);
	}

	async getVersionControlByPath(path: Path): Promise<{ gitVersionControl: GitVersionControl; relativePath: Path }> {
		return { gitVersionControl: this, relativePath: path };
	}

	async reset(opts: ResetOptions): Promise<void> {
		await this._gitRepository.reset(opts);
		this.update();
	}

	async restore(staged: boolean, filePaths: Path[]): Promise<void> {
		return this._gitRepository.restore(staged, filePaths);
	}

	async gc(opts: GcOptions): Promise<void> {
		return await this._gitRepository.gc(opts);
	}

	async lfsPrune(): Promise<void> {
		return await this._gitRepository.lfsPrune();
	}

	async healthcheck(): Promise<void> {
		return await this._gitRepository.healthcheck();
	}

	async storageStats(): Promise<StorageStats> {
		return await this._gitRepository.storageStats();
	}

	getCommitAuthors(pathspecs?: string[]): Promise<CommitAuthorInfo[]> {
		return this._gitRepository.getCommitAuthors(pathspecs);
	}

	getCommitRange(pathspecs?: string[]): Promise<CommitRangeInfo | null> {
		return this._gitRepository.getCommitRange(pathspecs);
	}

	hasMergeConflictsWithRemoteBranch(branch: GitBranch | string, data: GitSourceData): Promise<string[]> {
		return this._gitRepository.hasMergeConflictsWithRemoteBranch(branch, data);
	}

	async getCommitInfo(oid?: GitVersion, depth = 20, filters?: GitRevisionsFilter): Promise<GitVersionDataSet> {
		const newOid = oid ?? (await this.getHeadCommit());
		const data = await this._gitRepository.getCommitInfo(newOid, {
			depth,
			simplify: true,
			filters,
			includeChangedFiles: true,
		});
		let reachedFirstCommit = false;
		if (data.length < depth) reachedFirstCommit = true;
		else {
			try {
				reachedFirstCommit = !(await this.getParentCommitHash(new GitVersion(data[data.length - 1].oid)));
			} catch {
				reachedFirstCommit = true;
			}
		}

		return {
			data: data.map(
				(x): GitVersionData => ({
					author: x.author,
					timestamp: x.timestamp,
					oid: x.oid,
					summary: x.summary,
					parents: x.parents,
					stat: x.stat,
				}),
			),
			reachedFirstCommit,
		};
	}

	async getConfigVal(name: string): Promise<string> {
		return await this._gitRepository.getConfigVal(name);
	}

	async setConfigVal(name: string, val: ConfigValue): Promise<void> {
		return await this._gitRepository.setConfigVal(name, val);
	}

	private async _getVersionControlsAndItsFiles(filePaths: Path[]): Promise<Map<GitVersionControl, Path[]>> {
		const versionControlsAndFiles = new Map<GitVersionControl, Path[]>();

		for (const filePath of filePaths) {
			const items = await this.getVersionControlByPath(filePath);
			if (!items) return;
			const { gitVersionControl, relativePath } = items;

			if (versionControlsAndFiles.has(gitVersionControl)) {
				versionControlsAndFiles.get(gitVersionControl).push(relativePath);
			} else {
				versionControlsAndFiles.set(gitVersionControl, [relativePath]);
			}
		}

		return versionControlsAndFiles;
	}

	private _initCurrentVersion(): void {
		this._currentVersion = this._gitRepository.getHeadCommit();
	}

	private _initCurrentBranch(): void {
		this._currentBranch = this._gitRepository.getCurrentBranch();
	}

	private _initCurrentBranchName(): void {
		this._currentBranchName = this._gitRepository.getCurrentBranchName();
	}

	private _initAllBranches(): void {
		this._allBranches = this._gitRepository.getAllBranches();
	}
}
