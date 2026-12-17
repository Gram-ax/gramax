import { DependencyCheck } from "@core/ContentCache/ContentCache";
import { articleDependency, type Dependency } from "@core/ContentCache/Dependency";
import { type WorkspaceSnapshot, workspaceDependencies } from "@core/ContentCache/WorkspaceFingerprints";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { FileMark } from "@core/FileStructue/backend/FileStructureBackend";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type CommentProvider from "@ext/markdown/elements/comment/edit/logic/CommentProvider";
import articleContentIfPresent from "@ext/markdown/elements/comment/edit/logic/caches/articleContentIfPresent";

/** An article's comments as a cache keeps them, with the sources they were taken from. */
export interface CommentsEntry<T> {
	comments: T;
	/** Absent while the article's file could not be read: such an entry is kept in memory only. */
	dependencies?: Dependency[];
}

/** What the comments caches of a catalog are built from: each article's text and its comments file. */
export class CommentsCacheSources {
	constructor(
		private readonly _fp: FileProvider,
		private readonly _catalog: Catalog,
		private readonly _commentProvider: CommentProvider,
	) {}

	/**
	 * The sources of the comments of the article at `path` now; `undefined` while its file is not there. Read from the
	 * files, not the scan: a comment written since makes the scan's word on the comments file stale.
	 */
	async dependenciesOf(path: Path): Promise<Dependency[] | undefined> {
		const article = this._catalog.findItemByItemPath<Article>(path);
		if (!article) return undefined;
		const text = await articleContentIfPresent(article);
		if (text === null) return undefined;
		const key = this._commentProvider.getFilePath(article.ref.path).value;
		const comments = await this._check([]).current({ kind: "file", key, fingerprint: null });
		return comments ? [articleDependency(article, text), comments] : undefined;
	}

	/**
	 * Drops every entry whose article or comments file changed since it was made, and takes the scan's signatures
	 * into the ones that hold, so that the next load reads nothing. True when an entry changed.
	 */
	async refresh<T>(entries: Map<string, CommentsEntry<T>>): Promise<boolean> {
		const check = this._check([...entries.keys()]);
		let changed = false;
		await [...entries].forEachAsync(async ([path, entry]) => {
			const holds = entry.dependencies && (await Promise.all(entry.dependencies.map((d) => check.holds(d))));
			if (entries.get(path) !== entry) return;
			if (!holds?.every(Boolean)) {
				entries.delete(path);
				changed = true;
				return;
			}
			const current = await Promise.all(entry.dependencies.map((d) => check.current(d)));
			if (current.every((now, i) => now.signature === entry.dependencies[i].signature)) return;
			entries.set(path, { ...entry, dependencies: current });
			changed = true;
		});
		return changed;
	}

	private _check(articlePaths: string[]): DependencyCheck {
		const marks = new Map<string, FileMark | null | undefined>();
		for (const value of articlePaths) {
			const article = this._catalog.findItemByItemPath<Article>(new Path(value));
			if (article) marks.set(this._commentProvider.getFilePath(article.ref.path).value, article.commentsFile);
		}
		return new DependencyCheck(workspaceDependencies(this._snapshot(marks)));
	}

	/** A comments file the scan saw, or saw missing, is told by its listing: an unchanged one is not read. */
	private _snapshot(marks: Map<string, FileMark | null | undefined>): WorkspaceSnapshot {
		return {
			article: async (path) => this._catalog.findItemByItemPath<Article>(path) ?? null,
			catalog: async (name) => (name === this._catalog.name ? this._catalog : undefined),
			file: async (path) => ((await this._fp.exists(path)) ? await this._fp.read(path) : null),
			fileMark: async (path) => marks.get(path.value),
		};
	}
}
