import type { RunningOperation } from "@app/resolveModule/rustcall/running";
import getGitError from "@ext/git/core/GitCommands/errors/logic/getGitError";
import { LibGit2BaseCommands } from "@ext/git/core/GitCommands/LibGit2BaseCommands";
import type GitVersionData from "@ext/git/core/model/GitVersionData";
import type { VersionControlInfo } from "@ext/VersionControl/model/VersionControlInfo";
import { normalizeTreeScope } from "@ext/versioning/GitTreeScopeParser";
import Path from "../../../../logic/FileProvider/Path/Path";
import type SourceData from "../../../storage/logic/SourceDataProvider/model/SourceData";
import { FileStatus } from "../../../Watchers/model/FileStatus";
import { GitBranch } from "../GitBranch/GitBranch";
import type { GitStatus } from "../GitWatcher/model/GitStatus";
import type GitSourceData from "../model/GitSourceData.schema";
import { GitVersion } from "../model/GitVersion";
import * as git from "./LibGit2IntermediateCommands";
import type GitCommandsModel from "./model/GitCommandsModel";
import type {
	CancelToken,
	DiffConfig,
	DiffTree2TreeInfo,
	DirEntry,
	DirStat,
	FileStat,
	GcOptions,
	GetCommitInfoOpts,
	LfsObjectFile,
	MergeOptions,
	RefInfo,
	RemoteProgress,
	ResetOptions,
	StorageStats,
	TreeReadScope,
} from "./model/GitCommandsModel";

class LibGit2Commands extends LibGit2BaseCommands implements GitCommandsModel {
	constructor(repoPath: Path) {
		super(repoPath.value);
	}

	isInit(): Promise<boolean> {
		return git.isInit({ repoPath: this._repoPath });
	}

	isBare(): Promise<boolean> {
		return git.isBare({ repoPath: this._repoPath });
	}

	async init(data: SourceData): Promise<void> {
		await git.init({ repoPath: this._repoPath, creds: this._intoCreds(data) });
	}

	async clone(
		url: string,
		source: GitSourceData,
		cancelToken: CancelToken,
		branch?: string,
		depth?: number,
		isBare?: boolean,
		allowNonEmptyDir?: boolean,
		skipLfsPull?: boolean,
		onProgress?: (progress: RemoteProgress) => void,
	) {
		try {
			await git.clone(
				{
					creds: this._intoCreds(source),
					opts: {
						to: this._repoPath,
						url,
						cancelToken: cancelToken,
						branch,
						depth: depth || 0,
						allowNonEmptyDir,
						isBare,
						skipLfsPull,
					},
				},
				onProgress,
			);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath, repUrl: url, branchName: branch }, "clone");
		}
	}

	async recover(
		data: GitSourceData,
		cancelToken: CancelToken,
		onProgress: (progress: RemoteProgress) => void,
	): Promise<void> {
		await git.recover({ repoPath: this._repoPath, creds: this._intoCreds(data), cancelToken }, onProgress);
	}

	cancel(id: number): Promise<boolean> {
		return git.cancel(id);
	}

	listRunning(): Promise<RunningOperation[]> {
		return git.listRunning();
	}

	attachRunning(operation: RunningOperation, onProgress: (progress: RemoteProgress) => void): Promise<boolean> {
		return git.attachRunning(operation, onProgress);
	}

	async commit(message: string, data: SourceData, parents?: string[], paths?: string[]): Promise<GitVersion> {
		await git.commit({
			repoPath: this._repoPath,
			creds: this._intoCreds(data),
			opts: { message, parentRefs: parents || null, files: paths || null },
		});
		const oid = (await this.getHeadCommit("HEAD")).toString();
		return new GitVersion(oid);
	}

	async status(type: "index" | "workdir", withStats = false, withArticleConflicts = false): Promise<GitStatus[]> {
		const status = await git.status({
			repoPath: this._repoPath,
			index: type === "index",
			withArticleConflicts,
			withStats,
		});
		return (
			status?.map((s) => ({
				path: new Path(s.path),
				status: FileStatus[s.status],
				isUntracked: true,
				...(withStats ? { added: s.added, deleted: s.deleted } : {}),
				...(s.unresolvedCount === undefined ? {} : { unresolvedCount: s.unresolvedCount }),
			})) ?? []
		);
	}

	async fileStatus(filePath: Path): Promise<GitStatus> {
		const status = await git.statusFile({ repoPath: this._repoPath, filePath: filePath.value });
		return {
			path: filePath,
			status: FileStatus[status],
			isUntracked: true,
		};
	}

	async push(
		data: GitSourceData,
		cancelToken?: CancelToken,
		onProgress?: (progress: RemoteProgress) => void,
	): Promise<void> {
		await git.push(
			{
				repoPath: this._repoPath,
				creds: this._intoCreds(data),
				opts: { cancelToken: cancelToken || git.createCancelToken(), force: false },
			},
			onProgress,
		);
	}

	async fetch(data: GitSourceData, force = false, lock = true): Promise<void> {
		await git.fetch({
			repoPath: this._repoPath,
			creds: this._intoCreds(data),
			opts: { cancelToken: 0, force },
			lock,
		});
	}

	async checkout(data: GitSourceData, ref: string, force?: boolean): Promise<void> {
		await git.checkout({
			repoPath: this._repoPath,
			creds: this._intoCreds(data),
			refName: ref,
			force: force ?? false,
		});
	}

	async setHead(refname: string): Promise<void> {
		await git.setHead({ repoPath: this._repoPath, refname });
	}

	async merge(data: GitSourceData, opts: MergeOptions): Promise<git.MergeResult> {
		const res = await git.merge({ repoPath: this._repoPath, creds: this._intoCreds(data), opts });
		return res?.length ? res : [];
	}

	async hasMergeConflicts(branch: string, data: GitSourceData): Promise<string[]> {
		return git.hasMergeConflicts({ repoPath: this._repoPath, creds: this._intoCreds(data), branch });
	}

	async formatMergeMessage(data: SourceData, opts: MergeOptions): Promise<string> {
		return git.formatMergeMessage({ repoPath: this._repoPath, creds: this._intoCreds(data), opts });
	}

	async add(paths?: Path[], force = false) {
		// An empty list means there is nothing to add, and only `undefined` means "everything". Both
		// used to arrive here as `["."]`, so a caller that had computed "no files changed" asked for a
		// walk of the whole catalog instead of doing nothing — a second of it on a real catalog.
		if (paths?.length === 0) return;

		const patterns = paths?.map((p) => p.value) ?? ["."];
		await git.add({ repoPath: this._repoPath, patterns, force });
	}

	async diff(opts: DiffConfig): Promise<DiffTree2TreeInfo> {
		if (opts.compare.type === "tree") {
			if (opts.compare.old) opts.compare.old = opts.compare.old.toString();
			if (opts.compare.new) opts.compare.new = opts.compare.new.toString();
		}

		if (opts.compare.type === "workdir" || opts.compare.type === "index") {
			if (opts.compare.tree) opts.compare.tree = opts.compare.tree.toString();
		}

		const info = await git.diff({ repoPath: this._repoPath, opts });
		if (!info) return;
		info.files = info.files.map((s) => ({
			...s,
			status: FileStatus[s.status],
			oldPath: s.oldPath ? new Path(s.oldPath as unknown as string) : undefined,
			path: new Path(s.path as unknown as string),
		}));

		if (typeof info.mergeBase === "string") {
			info.mergeBase = new GitVersion(info.mergeBase);
		}

		return info;
	}

	getFileHistory(filePath: Path, offset: number, limit: number): Promise<VersionControlInfo[]> {
		return git.fileHistory({ repoPath: this._repoPath, filePath: filePath.value, offset, limit });
	}

	async getCommitInfo(oid: string, opts: GetCommitInfoOpts): Promise<GitVersionData[]> {
		const raw = await git.getCommitInfo({
			repoPath: this._repoPath,
			oid,
			opts: { ...opts, includeChangedFiles: true },
		});

		return raw.map((r) => ({
			author: r.author,
			timestamp: r.timestamp,
			oid: r.oid,
			summary: r.summary,
			parents: r.parents,
			stat: {
				added: r.stat.added,
				deleted: r.stat.deleted,
				changedFiles: r.stat.changedFiles,
			},
		}));
	}

	async getDefaultBranch(source: GitSourceData): Promise<GitBranch | null> {
		const branch = await git.defaultBranch({ repoPath: this._repoPath, creds: this._intoCreds(source) });
		return branch ? new GitBranch(branch) : null;
	}

	async getCurrentBranch(): Promise<GitBranch> {
		const data = await git.branchInfo({ repoPath: this._repoPath, name: null });
		return new GitBranch(data);
	}

	async getCurrentBranchName(): Promise<string> {
		const data = await git.branchInfo({ repoPath: this._repoPath, name: null });
		return data.name;
	}

	async getAllBranches(): Promise<GitBranch[]> {
		const data = await git.getAllBranches({ repoPath: this._repoPath });
		return data
			.map((d) => {
				d.name = d.name.replace("origin/", "");
				return d;
			})
			.map((d) => new GitBranch(d));
	}

	async getBranch(name: string): Promise<GitBranch> {
		const data = await git.branchInfo({ repoPath: this._repoPath, name });
		return new GitBranch(data);
	}

	async getCommitHash(ref: string): Promise<GitVersion> {
		const data = await git.branchInfo({ repoPath: this._repoPath, name: ref });
		return new GitVersion(data.lastCommitOid);
	}

	deleteBranch(name: string, remote?: boolean, data?: GitSourceData): Promise<void> {
		return git.deleteBranch({
			repoPath: this._repoPath,
			name,
			remote: remote ?? false,
			creds: data ? this._intoCreds(data) : undefined,
		});
	}

	async addRemote(url: string): Promise<void> {
		await git.addRemote({ repoPath: this._repoPath, name: "origin", url });
	}

	newBranch(name: string): Promise<void> {
		return git.newBranch({ repoPath: this._repoPath, name });
	}

	restore(staged: boolean, filePaths: Path[]): Promise<void> {
		return git.restore({ repoPath: this._repoPath, staged, paths: filePaths.map((p) => p.value) });
	}

	async pullLfsObjects(
		data: GitSourceData,
		paths: string[],
		checkout: boolean,
		cancelToken: CancelToken,
		scope?: TreeReadScope,
	): Promise<void> {
		// arg order matters: the next backend spreads this object positionally into the napi binding
		await git.pullLfsObjects({
			repoPath: this._repoPath,
			creds: this._intoCreds(data),
			scope: normalizeTreeScope(scope) ?? "HEAD",
			paths,
			checkout,
			cancelToken,
		});
	}

	lfsObjectFile(
		data: GitSourceData,
		path: string,
		cancelToken: CancelToken,
		scope?: TreeReadScope,
	): Promise<LfsObjectFile | null> {
		// arg order matters: the next backend spreads this object positionally into the napi binding
		return git.lfsObjectFile({
			repoPath: this._repoPath,
			creds: this._intoCreds(data),
			scope: normalizeTreeScope(scope) ?? "HEAD",
			path,
			cancelToken,
		});
	}

	reset(opts: ResetOptions): Promise<void> {
		return git.reset({
			repoPath: this._repoPath,
			opts: {
				mode: opts.mode,
				head: opts.head?.toString() || null,
			},
		});
	}

	getParentCommit(commitOid: string): Promise<string> {
		return git.getParent({ repoPath: this._repoPath, oid: commitOid });
	}

	async applyStash(stashOid: string): Promise<git.MergeResult> {
		try {
			const res = await git.stashApply({ repoPath: this._repoPath, oid: stashOid });
			return res?.length ? res : [];
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath, theirs: stashOid });
		}
	}

	countChangedFiles(searchIn: string): Promise<git.UpstreamCountFileChanges> {
		return git.graphHeadUpstreamFiles({ repoPath: this._repoPath, searchIn });
	}

	/**
	 * The same replay, merged against the index instead of `HEAD`.
	 *
	 * Used when the stash outlived the operation that took it: by the time this runs the user has been
	 * editing again, and those edits are in the index. See `stash_restore` in `crates/git`.
	 */
	async restoreStash(stashOid: string): Promise<git.MergeResult> {
		try {
			const res = await git.stashRestore({ repoPath: this._repoPath, oid: stashOid });
			return res?.length ? res : [];
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath, theirs: stashOid });
		}
	}

	listStashes(): Promise<git.StashInfo[]> {
		return git.stashList({ repoPath: this._repoPath });
	}

	deleteStash(stashOid: string): Promise<void> {
		return git.stashDelete({ repoPath: this._repoPath, oid: stashOid });
	}

	stash(): Promise<string> {
		return git.stash({ repoPath: this._repoPath, message: null });
	}

	async stashParent(stashOid: string): Promise<GitVersion> {
		return new GitVersion(await this.getParentCommit(stashOid));
	}

	async getHeadCommit(branch: string): Promise<GitVersion> {
		const data = await git.branchInfo({ repoPath: this._repoPath, name: branch });
		return new GitVersion(data.lastCommitOid);
	}

	async getRemoteBranchName(name: string): Promise<string> {
		const branch = await this.getBranch(name);
		return branch.getData().remoteName;
	}

	getRemoteUrl(): Promise<string> {
		return git.getRemoteUrl({ repoPath: this._repoPath });
	}

	hasRemote(): Promise<boolean> {
		return git.hasRemotes({ repoPath: this._repoPath });
	}

	showFileContent(path: Path, hash?: GitVersion): Promise<string> {
		return git.getContent({ repoPath: this._repoPath, path: path.value, oid: hash ? hash.toString() : undefined });
	}

	getRemoteName(): Promise<string> {
		const REMOTE = "origin";
		return Promise.resolve(REMOTE);
	}

	getCommitAuthors(pathspecs?: string[]): Promise<git.CommitAuthorInfo[]> {
		return git.getCommitAuthors({ repoPath: this._repoPath, pathspecs });
	}

	getCommitRange(pathspecs?: string[]): Promise<git.CommitRangeInfo | null> {
		return git.getCommitRange({ repoPath: this._repoPath, pathspecs });
	}

	readFile(filePath: Path, scope: TreeReadScope): Promise<ArrayBuffer> {
		return git.readFile({ repoPath: this._repoPath, scope, path: filePath.value });
	}

	readDir(dirPath: Path, scope: TreeReadScope): Promise<DirEntry[]> {
		return git.readDir({ repoPath: this._repoPath, scope, path: dirPath.value });
	}

	fileStat(filePath: Path, scope: TreeReadScope): Promise<FileStat> {
		return git.fileStat({ repoPath: this._repoPath, scope, path: filePath.value });
	}

	readDirStats(dirPath: Path, scope: TreeReadScope): Promise<DirStat[]> {
		return git.readDirStats({ repoPath: this._repoPath, scope, path: dirPath.value });
	}

	fileExists(filePath: Path, scope: TreeReadScope): Promise<boolean> {
		return git.fileExists({ repoPath: this._repoPath, scope, path: filePath.value });
	}

	async getConfigVal(name: string): Promise<string> {
		return await git.getConfigVal({ repoPath: this._repoPath, name });
	}

	setConfigVal(name: string, val: git.ConfigValue): Promise<void> {
		return git.setConfigVal({ repoPath: this._repoPath, name, val });
	}

	async getReferencesByGlob(patterns: string[]): Promise<RefInfo[]> {
		const refs = await git.getRefsByGlobs({ repoPath: this._repoPath, patterns });
		return refs.map((r) => {
			if (r.kind === "tag") {
				return {
					kind: r.kind,
					name: r.name,
					encodedName: encodeURIComponent(r.name),
					oid: new GitVersion(r.oid),
					isLightweight: !!r.isLightweight,
					author: r.author,
					date: r.date,
				};
			}
			return {
				kind: r.kind,
				name: r.name,
				encodedName: encodeURIComponent(r.name),
				date: r.date,
			};
		});
	}

	async gc(opts: GcOptions): Promise<void> {
		return await git.gc({ repoPath: this._repoPath, opts });
	}

	async lfsPrune(): Promise<void> {
		await git.lfsPrune({ repoPath: this._repoPath });
	}

	async healthcheck(): Promise<void> {
		return await git.healthcheck({ repoPath: this._repoPath });
	}

	async storageStats(): Promise<StorageStats> {
		return await git.storageStats({ repoPath: this._repoPath });
	}
}

export default LibGit2Commands;
