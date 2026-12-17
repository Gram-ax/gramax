import type Context from "@core/Context/Context";
import type { UnsubscribeToken } from "@core/Event/EventEmitter";
import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import type { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { pullGitLfsObjects } from "@core/GitLfs/logic/pullGitLfsObjects";
import type ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import { disputesOutsideText, isFileConflict } from "@ext/git/core/GitConflict/logic/isOpenConflict";
import materializeIncomingResources from "@ext/git/core/GitConflict/logic/materializeIncomingResources";
import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import type MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import {
	applyGitConflictMetadata,
	containsGitConflictNode,
	countUnresolvedGitConflicts,
} from "@ext/markdown/elements/gitConflict/edit/logic/containsGitConflict";
import type { JSONContent } from "@tiptap/core";

type RenderedUpdate = {
	article: Article;
	catalog: ReadonlyCatalog;
	ctx?: Context;
	rp?: RepositoryProvider;
	tree: JSONContent;
	markdown: string;
};

type SavedUpdate = RenderedUpdate & {
	conflict?: ArticleConflictRecord;
	manifest: ConflictManifestProvider;
	repoPath: string;
};

export default class ArticleConflictEvents implements EventHandlerCollection {
	private _refs: UnsubscribeToken[] = [];
	private _articleRefs = new WeakMap<Article, UnsubscribeToken[]>();
	private _observed = new WeakSet<Article>();
	private _rendered = new WeakMap<Article, RenderedUpdate>();
	private _prepared = new WeakMap<Article, SavedUpdate>();
	private _saved = new WeakMap<Article, SavedUpdate>();

	constructor(private _formatter: MarkdownFormatter) {}

	mount(): void {
		this._refs.push(
			this._formatter.events.on("render", ({ context, tree, markdown }) => {
				if (!context) return;
				this._onRender(context, tree, markdown);
			}),
		);
	}

	private _onRender(context: ParserContext, tree: JSONContent, markdown: string): void {
		const article = context.getArticle();
		const catalog = context.getCatalog();
		if (!article || !catalog?.repo?.conflictManifest) return;
		this._observe(article);
		const ctx = (catalog as { ctx?: Context }).ctx;
		const rp = context.getRepositoryProvider?.();
		this._rendered.set(article, { article, catalog, ctx, markdown, rp, tree });
	}

	private _observe(article: Article): void {
		if (this._observed.has(article)) return;
		this._observed.add(article);
		this._articleRefs.set(article, [
			article.events.on("item-pre-save", ({ item, mutable }) =>
				this._onPreSave(item as Article, mutable.content),
			),
			article.events.on("item-changed", ({ item }) => this._onChanged(item as Article)),
			article.events.on("item-update-content", ({ item }) => this._onUpdateContent(item as Article)),
		]);
	}

	private async _onPreSave(article: Article, content: string): Promise<void> {
		const rendered = this._rendered.get(article);
		if (!rendered || rendered.markdown !== content) return;
		this._rendered.delete(article);

		const manifest = rendered.catalog.repo.conflictManifest;
		if (!manifest) return;
		const repoPath = rendered.catalog.getRepositoryRelativePath(article.ref).value;
		const conflict = (await manifest.read()).files[repoPath];
		const repositoryState = (await rendered.catalog.repo.getState()).inner;
		const isActiveConflict =
			(repositoryState.value === "mergeConflict" || repositoryState.value === "stashConflict") &&
			repositoryState.data.conflictFiles.some((file) => file.path === repoPath);
		// A conflict decided outside the body — properties, a deletion — has nothing in the document to
		// hold a node, so a document without one is not a document that lost one.
		const expectsNode =
			conflict && !isFileConflict(conflict)
				? conflict.unresolvedCount > disputesOutsideText(conflict)
				: !conflict && isActiveConflict;
		if (expectsNode && !containsGitConflictNode(rendered.tree)) {
			throw new Error("An unresolved article conflict must be resolved before its node can be removed");
		}

		if (conflict) {
			const materialized = await materializeIncomingResources({
				fp: rendered.catalog.repo.fileProvider,
				pullLfs:
					rendered.ctx && rendered.rp
						? async (sourceRepoPath, commitOid) => {
								await pullGitLfsObjects({
									catalog: rendered.catalog,
									ctx: rendered.ctx,
									paths: [sourceRepoPath],
									rp: rendered.rp,
									scope: { commit: commitOid },
								});
							}
						: undefined,
				record: conflict,
				repo: rendered.catalog.repo,
				tree: rendered.tree,
			});
			if (materialized.length) {
				await manifest.apply({ materializedResources: [{ path: repoPath, resources: materialized }] });
			}
		}

		this._prepared.set(article, { ...rendered, conflict, manifest, repoPath });
	}

	private async _onChanged(article: Article): Promise<void> {
		const prepared = this._prepared.get(article);
		if (!prepared) return;
		this._prepared.delete(article);
		if (prepared.conflict) {
			// Properties and the deletion are decided elsewhere; the save says nothing about them, and a
			// count taken from the document alone would report the article as done with one open.
			await prepared.manifest.setUnresolvedCount(
				prepared.repoPath,
				countUnresolvedGitConflicts(prepared.tree) + disputesOutsideText(prepared.conflict),
			);
		} else if (!containsGitConflictNode(prepared.tree)) {
			await prepared.manifest.removeConflict(prepared.repoPath);
		}
		this._saved.set(article, prepared);
	}

	private async _onUpdateContent(article: Article): Promise<void> {
		const saved = this._saved.get(article);
		if (!saved) return;
		this._saved.delete(article);
		if (!saved.conflict) return;
		await article.parsedContent.write((content) => {
			if (content?.tree) applyGitConflictMetadata(content.tree, saved.conflict.incomingCommit);
			return content;
		});
	}
}
