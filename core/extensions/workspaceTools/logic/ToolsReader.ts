import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { Category } from "@core/FileStructue/Category/Category";
import type { Item } from "@core/FileStructue/Item/Item";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { ResolvedArticle } from "@ext/articleProvider/logic/ArticleScopes";
import GitTreeReadError from "@ext/git/core/GitCommands/errors/GitTreeReadError";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import type { GitStatus } from "@ext/git/core/GitWatcher/model/GitStatus";
import GitStash from "@ext/git/core/model/GitStash";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import type Repository from "@ext/git/core/Repository/Repository";
import t from "@ext/localization/locale/translate";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { GROUP_FOLDER, TOOLS_BRANCH } from "../model/constants";
import type { ToolsLinks, ToolsTreeNode, ToolsType } from "../model/types";
import type ToolsRuntime from "./ToolsRuntime";
import {
	buildToolsTree,
	listSelectableTools,
	readToolContent,
	readToolsTreeSource,
	type ToolsTreeChange,
	type ToolsTreeOverlay,
	type ToolsTreeSource,
} from "./ToolsTree";
import { parseToolsFile } from "./toolsPaths";

type Published = Catalog | "missing" | "unreadable" | "gone";

/** A tool with content: a folder of tools and an empty article are not listed. */
export type ListedTool = { id: string; article: Article; owner: Catalog };

type ToolsLayers = { published: Catalog | null; base: ToolsTreeSource[]; overlay: ToolsTreeOverlay };

type Worktree = { changed: Map<string, string>; changedPaths: string[]; deleted: Set<string> };

const NO_LINKS: ToolsLinks = { catalog: null, fragments: null, templates: null };

const toolKey = (type: ToolsType, id: string) => `${type}:${id}`;

const repoPathIn = (catalog: Catalog, item: Item): string => catalog.basePath.subDirectory(item.ref.path)?.value;

const isUsable = (repo: Repository): boolean => !!repo.gvc && !(repo instanceof BrokenRepository);

/** The full name: a bare `master` would be the local branch, which falls behind. */
export const toolsReference = async (repo: Repository): Promise<string> =>
	(await repo.gvc.isBare()) ? `refs/heads/${TOOLS_BRANCH}` : `refs/remotes/origin/${TOOLS_BRANCH}`;

export const findGroup = (catalog: Catalog, type: ToolsType): Category | undefined =>
	catalog
		.getRootCategory()
		.items.find((item) => item.type === ItemType.category && item.getFileName() === GROUP_FOLDER[type]) as Category;

export const findTool = (folder: Category, id: string): Item | undefined => {
	for (const item of folder.items) {
		if (item.getFileName() === id) return item;
		if (item.type !== ItemType.category) continue;
		const nested = findTool(item as Category, id);
		if (nested) return nested;
	}
};

const indexTools = (folder: Category, index: Map<string, Article[]>) => {
	for (const item of folder.items) {
		const id = item.getFileName();
		index.set(id, [...(index.get(id) ?? []), item as Article]);
		if (item.type === ItemType.category) indexTools(item as Category, index);
	}
};

/** Reads a tool from `origin/master`, unless this user changed its file: then from the working tree, or not at all. */
export default class ToolsReader {
	private _publishedByRepo = new WeakMap<Repository, Promise<Published>>();
	private _publishedOids = new WeakMap<Repository, string | null>();
	/** Reads and drops of one repository's published catalog, in order: a drop never lands inside a read. */
	private _queues = new WeakMap<Repository, Promise<unknown>>();
	private _indexes = new WeakMap<Catalog, Map<ToolsType, Map<string, Article[]>>>();
	private _worktree: { statuses: GitStatus[]; value: Worktree } | null = null;

	constructor(private readonly _runtime: ToolsRuntime) {}

	reset(): void {
		this._worktree = null;
	}

	resolve(type: ToolsType, id: string): Promise<ResolvedArticle | null> {
		return this._runtime.read(() => this._resolve(type, id), null);
	}

	resolveByPath(type: ToolsType, path: string): Promise<ResolvedArticle | null> {
		return this._runtime.read(() => this._resolveByPath(type, path), null);
	}

	tree(type: ToolsType): Promise<ToolsTreeNode[]> {
		return this._runtime.read(() => this._tree(type), []);
	}

	list(type: ToolsType): Promise<ListedTool[]> {
		return this._runtime.read(() => this._list(type), []);
	}

	link(type: ToolsType, id: string): Promise<{ pathname: string } | null> {
		return this._runtime.read(() => this._link(type, id), null);
	}

	links(): Promise<ToolsLinks> {
		return this._runtime.read(() => this._links(), NO_LINKS);
	}

	unpublished(): Promise<number> {
		return this._runtime.read(() => this._unpublished(), 0);
	}

	probe(): Promise<void> {
		return this._runtime.read(async () => {
			const repo = await this._readyRepository();
			if (repo) await this._readPublishedOnce(repo);
		}, undefined);
	}

	private async _list(type: ToolsType): Promise<ListedTool[]> {
		const layers = await this._layers(type);
		if (!layers) return [];

		const changedPaths = new Set(layers.overlay.changed.map(({ path }) => path));
		const tools: ListedTool[] = [];
		for (const { id, path } of listSelectableTools(layers.base, layers.overlay)) {
			const owner = changedPaths.has(path) ? await this._runtime.workingTree() : layers.published;
			const article = owner?.findItemByItemPath<Article>(owner.basePath.join(new Path(path)));
			if (article) tools.push({ id, article, owner });
		}
		return tools;
	}

	private async _resolve(type: ToolsType, id: string): Promise<ResolvedArticle | null> {
		const repo = await this._readyRepository();
		if (!repo) return null;

		const worktree = await this._readWorktree(repo);
		const changed = worktree.changed.get(toolKey(type, id));
		if (changed) {
			const own = await this._workingTreeArticle(changed);
			if (own) return own;
		}

		const published = await this._readPublishedOnce(repo);
		if (!published) return null;
		const article = this._index(published, type)
			.get(id)
			?.find((candidate) => !worktree.deleted.has(repoPathIn(published, candidate)));
		return article ? { article, owner: published } : null;
	}

	private async _resolveByPath(type: ToolsType, path: string): Promise<ResolvedArticle | null> {
		const repo = await this._readyRepository();
		if (!repo) return null;

		const worktree = await this._readWorktree(repo);
		const targetPath = new Path(path);
		if (worktree.changedPaths.length) {
			const workingTree = await this._runtime.workingTree();
			const repoPath = workingTree?.basePath.subDirectory(targetPath)?.value;
			if (
				repoPath &&
				parseToolsFile(repoPath)?.type === type &&
				worktree.changedPaths.includes(repoPath) &&
				!worktree.deleted.has(repoPath)
			) {
				const article = workingTree.findItemByItemPath<Article>(targetPath);
				if (article) return { article, owner: workingTree };
			}
		}

		const published = await this._readPublishedOnce(repo);
		const repoPath = published?.basePath.subDirectory(targetPath)?.value;
		if (
			!repoPath ||
			parseToolsFile(repoPath)?.type !== type ||
			worktree.deleted.has(repoPath) ||
			worktree.changedPaths.includes(repoPath)
		)
			return null;
		const article = published.findItemByItemPath<Article>(targetPath);
		return article ? { article, owner: published } : null;
	}

	private async _tree(type: ToolsType): Promise<ToolsTreeNode[]> {
		const layers = await this._layers(type);
		return layers ? buildToolsTree(layers.base, layers.overlay) : [];
	}

	private async _layers(type: ToolsType): Promise<ToolsLayers | null> {
		const repo = await this._readyRepository();
		if (!repo) return null;

		const published = await this._readPublishedOnce(repo);
		const group = published && findGroup(published, type);
		const sourceOf = (owner: Catalog, item: Item) => ({
			path: repoPathIn(owner, item),
			material:
				type !== "skill"
					? { kind: type, owner: owner.name, path: item.ref.path.removeExtraSymbols.value }
					: undefined,
		});
		const base = group ? await readToolsTreeSource(group, (item) => sourceOf(published, item)) : [];

		const worktree = await this._readWorktree(repo);
		const workingTree = worktree.changedPaths.length ? await this._runtime.workingTree() : null;
		const changed: ToolsTreeChange[] = [];
		for (const path of worktree.changedPaths) {
			const file = parseToolsFile(path);
			const item = workingTree?.findItemByItemPath<Article>(workingTree.basePath.join(new Path(path)));
			if (file.type !== type || !item) continue;
			changed.push({
				id: file.id,
				...sourceOf(workingTree, item),
				title: item.getTitle(),
				...(await readToolContent(item)),
				isFolder: file.isFolder,
				parentId: file.parentId,
			});
		}
		const deleted = Array.from(worktree.deleted).filter((path) => parseToolsFile(path).type === type);

		return { published, base, overlay: { changed, deleted } };
	}

	private async _link(type: ToolsType, id: string): Promise<{ pathname: string } | null> {
		const catalog = await this._ownCatalog();
		if (!catalog) return null;

		const group = findGroup(catalog, type);
		const item = (group && findTool(group, id)) ?? group;
		return { pathname: await catalog.getPathname(item) };
	}

	private async _links(): Promise<ToolsLinks> {
		const catalog = await this._ownCatalog();
		if (!catalog) return NO_LINKS;

		const groupLink = async (type: ToolsType) => {
			const group = findGroup(catalog, type);
			return group ? await catalog.getPathname(group) : null;
		};
		return {
			catalog: await catalog.getPathname(),
			fragments: await groupLink("fragment"),
			templates: await groupLink("template"),
		};
	}

	private async _unpublished(): Promise<number> {
		const repo = await this._repositoryOnDisk();
		if (!repo || repo.isBare) return 0;
		return (await this._statuses(repo)).length;
	}

	/** Everything a reload deletes, commits and stashes too; only the reload calls it, holding the folder. */
	async countUnpublished(): Promise<number | null> {
		const runtime = this._runtime;
		const fp = runtime.workspace.getFileProvider();
		try {
			if (!(await fp.exists(runtime.folder)) || !(await fp.readdir(runtime.folder)).length) return 0;
			const repo = await this._repositoryToCount();
			if (!repo) return null;
			if (repo.isBare) return 0;

			const paths = new Set((await repo.status(false)).map(({ path }) => path.value));
			for (const path of await this._committedPaths(repo)) paths.add(path);
			for (const path of await this._stashedPaths(repo)) paths.add(path);
			return paths.size;
		} catch (e) {
			addEvent("workspace-tools-unpublished-uncounted", Level.Important, { error: String(e) });
			return null;
		}
	}

	private async _repositoryToCount(): Promise<Repository | null> {
		const runtime = this._runtime;
		const entry = runtime.entry();
		if (!entry || !(await GitStorage.isInit(runtime.workspace.getFileProvider().default(), runtime.folder)))
			return null;
		const repo = isUsable(entry.repo)
			? entry.repo
			: (await runtime.workspace.getContextlessCatalog(entry.name))?.repo;
		return repo && isUsable(repo) ? repo : null;
	}

	private async _committedPaths(repo: Repository): Promise<string[]> {
		const gvc = repo.gvc;
		const published = (await gvc.getCommitHash(`origin/${TOOLS_BRANCH}`)).toString();

		const heads = new Set<string>();
		for (const { name } of await gvc.getReferencesByGlob(["refs/heads/*"]))
			heads.add((await gvc.getCommitHash(name)).toString());
		const detached = await this._detachedHead();
		if (detached) heads.add(detached);

		const paths: string[] = [];
		for (const head of heads) {
			if (head === published) continue;
			const diff = await gvc.diff({
				compare: { type: "tree", old: published, new: head },
				renames: false,
				useMergeBase: true,
			});
			for (const file of diff.files) paths.push(file.path.value);
		}
		return paths;
	}

	/** A detached head's commits are on no branch, and the folder takes them along. */
	private async _detachedHead(): Promise<string | null> {
		const fp = this._runtime.workspace.getFileProvider();
		const head = (await fp.read(this._runtime.folder.join(new Path(".git/HEAD"))))?.trim();
		if (!head) throw new Error("the tools repository has no HEAD");
		return head.startsWith("ref:") ? null : head;
	}

	/** A stash may be the only copy of work: core keeps one from an interrupted sync until the catalog is opened. */
	private async _stashedPaths(repo: Repository): Promise<string[]> {
		const gvc = repo.gvc;
		const paths: string[] = [];
		for (const { oid } of await gvc.listStashes()) {
			const parent = (await gvc.stashParent(new GitStash(oid))).toString();
			const diff = await gvc.diff({
				compare: { type: "tree", old: parent, new: oid },
				renames: false,
				useMergeBase: false,
			});
			paths.push(...diff.files.map((file) => `stash ${oid}: ${file.path.value}`));
			if (!diff.files.length) paths.push(`stash ${oid}`);
		}
		return paths;
	}

	/** A missing reference is looked for again at the next read: the first fetch that brings it moves no head. */
	private async _readPublishedOnce(repo: Repository): Promise<Catalog | null> {
		let published = this._publishedByRepo.get(repo);
		if (!published) {
			published = this._inOrder(repo, () => this._readPublished(repo));
			this._publishedByRepo.set(repo, published);
		}

		const result = await published;
		if (typeof result !== "string") {
			this._runtime.clearError("empty");
			this._runtime.clearError("read");
			return result;
		}
		if (this._publishedByRepo.get(repo) === published) this._publishedByRepo.delete(repo);
		if (result === "missing") this._runtime.failOnce("empty", t("workspace-tools.error-empty"));
		if (result === "unreadable") this._runtime.failOnce("read", t("workspace-tools.error-unreadable"));
		return null;
	}

	/** Not the fetch's `remoteHeadChanged`: that speaks of the remote's default branch, which need not be `master`. */
	publishedMoved(repo: Repository): Promise<boolean> {
		return this._runtime.read(async () => {
			if (!this._publishedOids.has(repo)) return false;
			const oid = await this._publishedOid(repo).catch(() => undefined);
			return oid !== this._publishedOids.get(repo);
		}, false);
	}

	/** `null` when the branch is missing: asking a missing branch for its commit is an error. */
	private async _publishedOid(repo: Repository): Promise<string | null> {
		const reference = await toolsReference(repo);
		if (!(await repo.gvc.getReferencesByGlob([reference])).length) return null;
		return (await repo.gvc.getCommitHash(reference.replace(/^refs\/(heads|remotes)\//, ""))).toString();
	}

	invalidate(repo: Repository): void {
		this._publishedByRepo.delete(repo);
		void this._inOrder(repo, async () => repo.scopedCatalogs.invalidateCache());
	}

	private _inOrder<T>(repo: Repository, run: () => Promise<T>): Promise<T> {
		const next = (this._queues.get(repo) ?? Promise.resolve()).then(run, run);
		this._queues.set(
			repo,
			next.catch(() => undefined),
		);
		return next;
	}

	/** A scoped catalog of a missing reference is never made: its providers would fail every later catalog read. */
	private async _readPublished(repo: Repository): Promise<Published> {
		const fs = this._runtime.workspace.getFileStructure();
		const entry = this._runtime.entry();
		if (!entry) return "gone";
		try {
			const reference = await toolsReference(repo);
			const oid = await this._publishedOid(repo);
			this._publishedOids.set(repo, oid);
			if (!oid) return "missing";
			return await repo.scopedCatalogs.getScopedCatalog(entry.basePath, fs, { reference });
		} catch (e) {
			addEvent("workspace-tools-published-unreadable", Level.Important, { error: String(e) });
			repo.scopedCatalogs.invalidateCache();
			return "unreadable";
		}
	}

	private async _readyRepository(): Promise<Repository | null> {
		const runtime = this._runtime;
		if (!runtime.repository || runtime.error?.kind === "mismatch" || !(await this._isOnDisk())) return null;
		const repo = await this._repositoryOnDisk();
		// A shared fragment may be read before its catalog is opened, where interrupted stashes are restored.
		if (repo && !repo.isBare) await this._inOrder(repo, () => repo.getState());
		return repo;
	}

	/** Opens even a broken repository or one of the previous path: the user reloads or publishes from here. */
	private async _ownCatalog(): Promise<Catalog | null> {
		if (!this._runtime.repository || !(await this._isOnDisk())) return null;
		return await this._runtime.workingTree();
	}

	private async _isOnDisk(): Promise<boolean> {
		const runtime = this._runtime;
		const isOnDisk = !!runtime.entry() && (await runtime.isOnDisk());
		if (!isOnDisk) runtime.missing();
		return isOnDisk;
	}

	/** Loading the catalog reopens an entry made before the clone; one core marked broken stays so until a reload. */
	private async _repositoryOnDisk(): Promise<Repository | null> {
		const entry = this._runtime.entry();
		if (!entry || !(await this._runtime.isOnDisk())) return null;
		if (isUsable(entry.repo)) return entry.repo;
		if (this._runtime.workspace.getFileStructure().isReadOnly && entry.repo instanceof BrokenRepository) {
			if (entry.repo.error instanceof GitTreeReadError) return entry.repo;
			this._runtime.broken();
			return null;
		}
		const repo = (await this._runtime.workingTree())?.repo;
		if (repo instanceof BrokenRepository) this._runtime.broken();
		return repo && isUsable(repo) ? repo : null;
	}

	private async _statuses(repo: Repository): Promise<GitStatus[]> {
		if (repo.isBare) return [];
		try {
			return await repo.status();
		} catch (e) {
			addEvent("workspace-tools-status-failed", Level.Internal, { error: String(e) });
			return [];
		}
	}

	private async _readWorktree(repo: Repository): Promise<Worktree> {
		const statuses = await this._statuses(repo);
		if (this._worktree?.statuses === statuses) return this._worktree.value;

		const value: Worktree = { changed: new Map(), changedPaths: [], deleted: new Set() };
		for (const { path, status } of statuses) {
			const file = parseToolsFile(path.value);
			if (!file) continue;
			if (status === FileStatus.delete) {
				value.deleted.add(path.value);
				continue;
			}
			value.changedPaths.push(path.value);
			const key = toolKey(file.type, file.id);
			if (!value.changed.has(key)) value.changed.set(key, path.value);
		}

		this._worktree = { statuses, value };
		return value;
	}

	private async _workingTreeArticle(repoPath: string): Promise<ResolvedArticle | null> {
		const catalog = await this._runtime.workingTree();
		const article = catalog?.findItemByItemPath<Article>(catalog.basePath.join(new Path(repoPath)));
		return article ? { article, owner: catalog } : null;
	}

	private _index(catalog: Catalog, type: ToolsType): Map<string, Article[]> {
		let byType = this._indexes.get(catalog);
		if (!byType) {
			byType = new Map();
			this._indexes.set(catalog, byType);
		}

		let index = byType.get(type);
		if (!index) {
			index = new Map();
			const group = findGroup(catalog, type);
			if (group) indexTools(group, index);
			byType.set(type, index);
		}
		return index;
	}
}
