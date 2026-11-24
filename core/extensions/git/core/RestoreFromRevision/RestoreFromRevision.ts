import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type ArticleParser from "@core/FileStructue/Article/ArticleParser";
import { awaitPendingArticleWrite } from "@core/FileStructue/Article/pendingArticleWrite";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import { pullGitLfsObjects } from "@core/GitLfs/logic/pullGitLfsObjects";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { CommitScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import { GitVersion } from "@ext/git/core/model/GitVersion";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import { type RestoreItem, sectionPagesOf } from "@ext/git/core/RestoreFromRevision/restoreState";
import t from "@ext/localization/locale/translate";
import assert from "assert";

export type RestorePlan = { writes: Map<string, Buffer>; deletes: Path[] };

const LFS_POINTER = "version https://git-lfs.github.com/spec/v1";

const commentsPathOf = (articlePath: string) => articlePath.replace(/\.md$/, ".comments.yaml");
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
// The rows come from the request: a path that leaves the catalog would be written or deleted outside it.
const isInCatalog = (path: string) => !path.startsWith("/") && !path.split("/").includes("..");

/**
 * Returns articles as they were just before a commit: the parent's version of each article, its comments, the
 * images and files the parent's version shows and the section pages it needs. Nothing is written until everything
 * is read, and nothing is written over a change that is not published yet.
 */
export default class RestoreFromRevision {
	constructor(
		private _catalog: Catalog,
		private _fs: FileStructure,
		private _parser: ArticleParser,
		private _rp: RepositoryProvider,
		private _ctx: Context,
	) {}

	/** Returns the paths of the restored articles. */
	async restore(commit: string, items: RestoreItem[]): Promise<string[]> {
		for (const item of items)
			await awaitPendingArticleWrite(this._catalog.name, this._catalog.getItemRefPath(new Path(item.new)).value);
		await this._catalog.repo.flushGitStaging();

		const plan = await this.plan(commit, items);
		await this._catalog.repo.gvc.restoreFiles(plan.writes, plan.deletes);
		await this._catalog.repo.flushGitStaging();
		return items.map((item) => item.old);
	}

	async plan(commit: string, items: RestoreItem[]): Promise<RestorePlan> {
		const gvc = this._catalog.repo.gvc;
		const parent = (await gvc.getParentCommitHash(new GitVersion(commit)))?.toString();
		if (!parent) throw new DefaultError(t("git.restore.error.no-parent"));
		const parentScope: CommitScope = { commit: parent };
		const atParent = (path: string) => gvc.fileExists(new Path(path), parentScope);
		const read = (path: string) => gvc.readFile(new Path(path), parentScope).then((b) => Buffer.from(b));

		const toWrite = new Set<string>();
		const toDelete = new Set<string>();
		const restored = new Set(items.flatMap((item) => [item.old, item.new]));
		const isShared = this._sharedResourceCheck(restored);

		for (const item of items) {
			assert(item.old.endsWith(".md") && item.new.endsWith(".md"), "Only articles are returned");
			assert(isInCatalog(item.old) && isInCatalog(item.new), "Only articles of the catalog are returned");
			if (!(await atParent(item.old))) throw new DefaultError(t("git.restore.error.no-parent"));
			const deleted = !(await gvc.fileExists(new Path(item.new), { commit }));
			const renamed = item.new !== item.old;
			// A rename deletes `new`: it must be the commit's own rename, not any article the request names.
			if (renamed)
				assert(
					!deleted && !(await atParent(item.new)) && !(await gvc.fileExists(new Path(item.old), { commit })),
					"Not a rename of this commit",
				);
			if ((deleted || renamed) && (await this._inWorkTree(item.old)))
				throw new DefaultError(t("git.restore.error.occupied"));
			if (!deleted && !(await this._inWorkTree(item.new))) throw new DefaultError(t("git.restore.error.moved"));

			toWrite.add(item.old);
			if (renamed) {
				toDelete.add(item.new);
				if (await this._inWorkTree(commentsPathOf(item.new))) toDelete.add(commentsPathOf(item.new));
			}

			// Comments go back to what they were: ones added with the spoiling change hang on text that is gone.
			const comments = commentsPathOf(item.old);
			if (await atParent(comments)) toWrite.add(comments);
			else if (!renamed && (await this._inWorkTree(comments))) toDelete.add(comments);

			for (const resource of await this._resourcesAt(parentScope, item.old)) {
				if (!(await this._inWorkTree(resource))) toWrite.add(resource);
				else if (!(await this._sameAsWorkTree(resource, await read(resource))) && !(await isShared(resource)))
					toWrite.add(resource);
			}

			for (const page of sectionPagesOf(item.old)) {
				if (!(await this._inWorkTree(page)) && (await atParent(page))) toWrite.add(page);
			}
		}

		await this._assertUnchanged([...toWrite, ...toDelete]);

		try {
			await pullGitLfsObjects({
				catalog: this._catalog,
				ctx: this._ctx,
				rp: this._rp,
				paths: [...toWrite].map((p) => new Path(p)),
				scope: parentScope,
			});
		} catch (error) {
			throw new DefaultError(t("git.restore.error.lfs"), error as Error);
		}

		const writes = new Map<string, Buffer>();
		for (const path of toWrite) {
			const content = await read(path);
			if (content.subarray(0, LFS_POINTER.length).toString() === LFS_POINTER)
				throw new DefaultError(t("git.restore.error.lfs"));
			writes.set(path, content);
		}

		return { writes, deletes: [...toDelete].map((p) => new Path(p)) };
	}

	private _workTreePath(repoPath: string) {
		return this._catalog.basePath.join(new Path(repoPath));
	}

	private async _inWorkTree(repoPath: string) {
		return this._fs.fp.exists(this._workTreePath(repoPath));
	}

	private async _sameAsWorkTree(repoPath: string, content: Buffer) {
		return content.equals(await this._fs.fp.readAsBinary(this._workTreePath(repoPath)));
	}

	/**
	 * A picture another live article shows stays as it is: returning one article must not change another. Matched by
	 * file name in the other articles' text — a false match only keeps a picture, it never overwrites one.
	 */
	private _sharedResourceCheck(restored: Set<string>) {
		let texts: Promise<string[]>;
		return async (resource: string) => {
			texts ??= Promise.all(
				this._catalog
					.getContentItems()
					.filter((article) => !restored.has(this._catalog.getRepositoryRelativePath(article.ref).value))
					.map((article) => this._fs.fp.read(article.ref.path).catch(() => "")),
			);
			const name = nameOf(resource);
			return (await texts).some((text) => text.includes(name));
		};
	}

	/** Pictures and files the article shows — not the articles it links to. */
	private async _resourcesAt(scope: CommitScope, repoPath: string): Promise<string[]> {
		const catalog = await this._catalog.repo.scopedCatalogs.getScopedCatalog(
			this._catalog.basePath,
			this._fs,
			scope,
		);
		const article = catalog.findItemByItemPath<Article>(catalog.getItemRefPath(new Path(repoPath)));
		if (!article) return [];
		if ((await article.parsedContent.isNull()) || article.isParseStale())
			await this._parser.parse(article, catalog);

		const manager = await article.parsedContent.read((p) => p?.parsedContext.getResourceManager() ?? null);
		if (!manager) return [];

		const resources = new Set<string>();
		for (const path of manager.resources) {
			const stored = await manager.resolveStored(path);
			const relative = stored && catalog.basePath.subDirectory(stored.absolutePath);
			if (relative?.value && !relative.value.endsWith(".md")) resources.add(relative.value);
		}
		return [...resources];
	}

	private async _assertUnchanged(paths: string[]) {
		const gvc = this._catalog.repo.gvc;
		const changes = [...(await gvc.getChanges("index")), ...(await gvc.getChanges("workdir"))];
		const changed = new Set(changes.map((change) => change.path.value));
		if (paths.some((path) => changed.has(path))) throw new DefaultError(t("git.restore.error.unpublished"));
	}
}
