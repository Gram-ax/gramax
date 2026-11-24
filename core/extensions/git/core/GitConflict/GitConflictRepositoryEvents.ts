import type { UnsubscribeToken } from "@core/Event/EventEmitter";
import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import type { UpdateItemProps } from "@core/FileStructue/Item/Item";
import asyncUtils from "@core/utils/asyncUtils";
import itemAtItemPath from "@ext/articleProvider/logic/itemAtItemPath";
import { findMergeConflict } from "@ext/git/actions/MergeConflictHandler/logic/MergeConflictFinder";
import type {
	GitMergeResultArticleConflict,
	GitMergeResultContent,
} from "@ext/git/actions/MergeConflictHandler/model/GitMergeResultContent";
import type ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import articleEditParse from "@ext/git/core/GitConflict/logic/articleEditParse";
import finalizeConflictOperation from "@ext/git/core/GitConflict/logic/finalizeConflictOperation";
import isIncomingDeletion from "@ext/git/core/GitConflict/logic/incomingDeletion";
import ingestArticleConflict from "@ext/git/core/GitConflict/logic/ingestArticleConflict";
import { isPlacementOpen } from "@ext/git/core/GitConflict/logic/isOpenConflict";
import { catalogKnowsProperty } from "@ext/git/core/GitConflict/logic/mergeProperties";
import isMineDeletion from "@ext/git/core/GitConflict/logic/mineDeletion";
import pairBothMoved, { attachCompanions } from "@ext/git/core/GitConflict/logic/pairBothMoved";
import partitionArticleConflicts from "@ext/git/core/GitConflict/logic/partitionArticleConflicts";
import persistArticleConflicts from "@ext/git/core/GitConflict/logic/persistArticleConflicts";
import pruneResolvedArticleConflicts from "@ext/git/core/GitConflict/logic/pruneResolvedArticleConflicts";
import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";
import type { RepositoryEvents } from "@ext/git/core/Repository/Repository";
import type RepositoryStateProvider from "@ext/git/core/Repository/state/RepositoryState";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import { addEvent, Level, traced } from "@ext/loggers/opentelemetry";
import type MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import { createPrivateParserContext } from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import resolveUnresolvedGitConflicts, {
	type BulkGitConflictResolution,
} from "@ext/markdown/elements/gitConflict/edit/logic/resolveUnresolvedGitConflicts";
import { hasScopeSeparator } from "@ext/versioning/addScopeToPath";

type RepositorySubscription = {
	gvc: Catalog["repo"]["gvc"];
	gvcTokens: UnsubscribeToken[];
	repo: Catalog["repo"];
	repoTokens: UnsubscribeToken[];
};

/** What the ingest did with the files it was handed: what stays open, what the merge editor keeps, and
 * every path the article took over — the ones it settled outright included, because git lists those as
 * conflicted until the repository state is told otherwise. */
type IngestResult = {
	inline: GitMergeResultArticleConflict[];
	fallback: GitMergeResultContent[];
	taken: string[];
};

export default class GitConflictRepositoryEvents implements EventHandlerCollection {
	private _refs: UnsubscribeToken[] = [];
	private _subscriptions = new WeakMap<Catalog, RepositorySubscription>();
	private _persistedResolutions = new WeakSet<RepositoryStateProvider>();

	constructor(
		private _fs: FileStructure,
		private _parser: MarkdownParser,
		private _formatter: MarkdownFormatter,
		private _parserContextFactory: ParserContextFactory,
	) {}

	mount(): void {
		this._refs.push(
			this._fs.events.on("catalog-read", ({ catalog }) => {
				this._refs.push(catalog.events.on("repository-set", ({ catalog }) => this._attach(catalog)));
				this._attach(catalog);
			}),
		);
	}

	private _attach(catalog: Catalog): void {
		const repo = catalog.repo;
		const gvc = repo?.gvc;
		if (!repo || !gvc || this._subscriptions.get(catalog)?.repo === repo) return;
		// A scoped catalog is a read-only view of a revision over this same repository — the publish
		// panel builds one for every diff. Attaching to it would answer each repository event twice and
		// reconcile the manifest against the committed text, which never had the markers in it.
		if (hasScopeSeparator(catalog.basePath.value)) return;

		const previous = this._subscriptions.get(catalog);
		if (previous) {
			previous.repoTokens.forEach((token) => previous.repo.events.off(token));
			previous.gvcTokens.forEach((token) => previous.gvc.events.off(token));
		}

		const repoTokens = [
			repo.events.on("conflicts-detected", (args) => this._onConflictsDetected(catalog, args)),
			repo.events.on("merge-resolved", (args) => this._onMergeResolved(catalog, args)),
			repo.events.on("resolve-git-conflicts", (args) => this._resolveAllConflicts(args.catalog, args.resolution)),
			repo.events.on("before-publish", (args) => finalizeConflictOperation(args.repo, args.sourceData)),
			// A sync's decisions stay open to change until something else moves the repository; a merge
			// still waits for its own commit at publish.
			repo.events.on("before-git-change", (args) =>
				finalizeConflictOperation(args.repo, args.sourceData, { only: "stash" }),
			),
		];
		const gvcTokens = [
			gvc.events.on("reset", async (args) => {
				if (args.reason !== "discard" || args.paths.length === 0) return;
				await repo.conflictManifest?.apply({ remove: args.paths.map((path) => path.value) });
				await finalizeConflictOperation(repo, null);
			}),
		];
		this._subscriptions.set(catalog, { gvc, gvcTokens, repo, repoTokens });

		void this._reconcileOpenConflicts(catalog);
	}

	private _parseArticles(catalog: ReadonlyCatalog) {
		return articleEditParse(this._parser, this._parserContextFactory, catalog);
	}

	private async _reconcileOpenConflicts(catalog: Catalog): Promise<void> {
		try {
			await pruneResolvedArticleConflicts(catalog, this._parseArticles(catalog));
		} catch (error) {
			addEvent("reconcile-open-conflicts-failed", Level.Important, { error: String(error) });
		}
	}

	private async _onConflictsDetected(
		catalog: Catalog,
		args: Parameters<RepositoryEvents["conflicts-detected"]>[0],
	): Promise<void> {
		await pruneResolvedArticleConflicts(catalog, this._parseArticles(catalog));
		const moves = pairBothMoved(args.mutable.mergeData);
		const { articles: paired, loose } = attachCompanions(moves.paired);
		// A path the stash or the pull brought in, not the catalog: one both sides added, or moved.
		const files = [...moves.rest, ...paired];
		const unknown = files.some(
			(file) =>
				file.path.endsWith(".md") && !itemAtItemPath(catalog, catalog.getItemRefPath(new Path(file.path))),
		);
		if (unknown) await catalog.update();
		const { fallback, inline } = await partitionArticleConflicts(
			[...moves.rest, ...loose.flatMap(moves.sourcesOf), ...paired],
			catalog,
			this._parseArticles(catalog),
		);
		const persisted = await persistArticleConflicts(inline, args.repo.conflictManifest);
		if (!persisted) return;

		const merged = await this._mergeInlineConflicts(catalog, inline, args.repo.conflictManifest);
		inline.length = 0;
		inline.push(...merged.inline);
		const placed = await this._standAtMinePlace(catalog, paired, merged.taken);
		// A move the article gave up goes back to the merge editor as the paths git reported, its files with it.
		args.mutable.mergeData = [...fallback, ...merged.fallback].flatMap((file) =>
			file.placement
				? [file.path, ...(file.placement.companions ?? []).map((companion) => companion.mine)].flatMap((path) =>
						moves.sourcesOf({ path }),
					)
				: [file],
		);
		await this._forgetIngestedFiles(args.repo, [...merged.taken, ...placed]);
		// `mergeData`, not the partition before the ingest: a file the ingest itself gave up is in there
		// too, and the merge state is the only way the merge editor can still be opened on it.
		if (inline.length === 0 || args.mutable.mergeData.length > 0) return;

		const state = await args.repo.getState();
		this._persistedResolutions.add(state);
		try {
			await state.resolveMerge([], args.sourceData);
		} finally {
			this._persistedResolutions.delete(state);
		}
		args.repo.gvc.resetCachedStatus();
	}

	/**
	 * Drops the articles taken into the document from the state git left behind.
	 *
	 * A mixed result keeps that state for the files Monaco still owns, and it is read again after a
	 * reload: an article left in it would be offered to the merge editor a second time, with its
	 * conflict already in the document.
	 */
	private async _restoreDeletedByMe(
		catalog: Catalog,
		manifest: ConflictManifestProvider,
		record: ArticleConflictRecord,
	): Promise<boolean> {
		if (!record.incoming) return false;
		const snapshot = await manifest.readSnapshot(record.incoming);
		if (snapshot.kind !== "available") return false;

		const repo = catalog.repo;
		await repo.fileProvider.write(repo.path.join(new Path(record.path)), snapshot.content);
		await catalog.update();
		return !!itemAtItemPath(catalog, catalog.getItemRefPath(new Path(record.path)));
	}

	/**
	 * Takes the incoming copy of an article both sides moved off the disk, so the catalog holds it once,
	 * at my place, until the reader says where it belongs. Returns the paths git listed for those moves
	 * beside the article itself: they are settled with it.
	 */
	private async _standAtMinePlace(catalog: Catalog, paired: GitMergeResultContent[], taken: string[]) {
		const ingested = new Set(taken);
		const placements = paired.flatMap((file) =>
			file.placement && ingested.has(file.path) ? [file.placement] : [],
		);
		const repo = catalog.repo;
		const companions = placements.flatMap((placement) => placement.companions ?? []);
		for (const { incoming } of [...placements, ...companions]) {
			const path = repo.path.join(new Path(incoming));
			if (await repo.fileProvider.exists(path)) await repo.fileProvider.delete(path);
		}
		if (placements.length) await catalog.update();
		return [
			...placements.flatMap(({ from, incoming }) => [from, incoming]),
			...companions.flatMap(({ from, incoming, mine }) => [from, incoming, mine]),
		];
	}

	private async _forgetIngestedFiles(repo: Catalog["repo"], taken: string[]): Promise<void> {
		if (!taken.length) return;
		const state = await repo.getState();
		const inner = state.inner;
		if (inner.value !== "mergeConflict" && inner.value !== "stashConflict") return;

		const ingested = new Set(taken);
		const conflictFiles = inner.data.conflictFiles.filter((file) => !ingested.has(file.path));
		if (conflictFiles.length === inner.data.conflictFiles.length) return;

		await state.saveState(
			inner.value === "mergeConflict"
				? { ...inner, data: { ...inner.data, conflictFiles } }
				: { ...inner, data: { ...inner.data, conflictFiles } },
		);
	}

	private _mergeInlineConflicts(
		catalog: Catalog,
		files: GitMergeResultArticleConflict[],
		manifest: ConflictManifestProvider,
	): Promise<IngestResult> {
		return traced("conflict-ingest", { level: Level.Important, omitResult: true }, async () =>
			this._mergeFiles(catalog, files, manifest),
		);
	}

	private async _mergeFiles(
		catalog: Catalog,
		files: GitMergeResultArticleConflict[],
		manifest: ConflictManifestProvider,
	): Promise<IngestResult> {
		const inline: GitMergeResultArticleConflict[] = [];
		const fallback: GitMergeResultContent[] = [];
		/** Everything the article took over, the ones it settled outright included. */
		const taken: string[] = [];
		/**
		 * Articles the merge editor owns from here; a record left behind would mark them conflicted twice.
		 * Given up conditionally: a property still in dispute is a decision nobody has made.
		 */
		const surrendered: string[] = [];
		const records = (await manifest.read()).files;

		for (const file of files) {
			let article = itemAtItemPath<Article>(catalog, catalog.getItemRefPath(new Path(file.path)));
			const record = records[file.path];
			// Already in the catalog when the merge wrote the incoming side back and a watcher saw it.
			if (record && isMineDeletion(record)) {
				const restored = !!article || (await this._restoreDeletedByMe(catalog, manifest, record));
				if (restored) {
					await manifest.apply({ counts: [{ path: file.path, unresolvedCount: 1 }] });
					addEvent("deleted-by-me", Level.Important, { path: file.path });
					taken.push(file.path);
					inline.push({ ...file, unresolvedCount: 1 });
					continue;
				}
				article = itemAtItemPath<Article>(catalog, catalog.getItemRefPath(new Path(file.path)));
			}
			if (!article || !record) {
				addEvent("fallback", Level.Important, {
					path: file.path,
					reason: article ? "no frozen record" : "no article",
				});
				fallback.push(file);
				surrendered.push(file.path);
				continue;
			}

			// Nothing to merge: the other side has no version of this article at all. The record is what
			// keeps the decision open, and the file stays as the reader left it.
			if (isIncomingDeletion(record)) {
				await manifest.apply({ counts: [{ path: file.path, unresolvedCount: 1 }] });
				addEvent("deleted-by-incoming", Level.Important, { path: file.path });
				taken.push(file.path);
				inline.push({ ...file, unresolvedCount: 1 });
				continue;
			}

			try {
				const context = await this._parserContextFactory.fromArticle(
					article,
					catalog,
					convertContentToUiLanguage(catalog.props.language),
				);
				const privateContext = createPrivateParserContext(context);
				const ingested = await ingestArticleConflict(
					file.content,
					record,
					manifest,
					(markdown) => this._parser.editParse(markdown, privateContext),
					getSchema(),
					catalogKnowsProperty(catalog.props.properties),
				);
				if (!ingested) {
					addEvent("fallback", Level.Important, { path: file.path, reason: "a side is missing" });
					fallback.push(file);
					surrendered.push(file.path);
					continue;
				}

				const markdown = await this._formatter.render(ingested.doc, context);
				if (findMergeConflict(markdown).length !== ingested.conflicts) {
					addEvent("fallback", Level.Important, {
						conflicts: ingested.conflicts,
						markers: findMergeConflict(markdown).length,
						path: file.path,
						reason: "the rendered markdown lost a marker",
					});
					fallback.push(file);
					surrendered.push(file.path);
					continue;
				}

				const unresolved = ingested.conflicts + ingested.properties.length + (isPlacementOpen(record) ? 1 : 0);
				// Settled, not forgotten: dropping the record here would take the three frozen sides with
				// it, and the merged article has not been written yet. The record goes when the merge is
				// published, which is also where the reader's undo stops being possible.
				if (unresolved === 0) await manifest.apply({ resolved: [file.path] });
				else {
					await manifest.apply({
						counts: [{ path: file.path, unresolvedCount: unresolved }],
						properties: [{ path: file.path, properties: ingested.properties }],
					});
				}

				article.setMergedProps(ingested.props as UpdateItemProps);
				await article.updateContent(markdown);
				await article.parsedContent.write(async () => this._parser.parse(await article.getContent(), context));
				await article.events.emit("item-update-content", { item: article });
				addEvent("merged", Level.Important, {
					conflicts: ingested.conflicts,
					mine: ingested.mineFrom,
					mineProps: ingested.minePropsFrom,
					path: file.path,
					properties: ingested.properties.map((dispute) => dispute.key),
					unioned: ingested.unionedProperties,
				});
				taken.push(file.path);
				if (unresolved > 0) inline.push({ ...file, unresolvedCount: unresolved });
			} catch (error) {
				addEvent("fallback", Level.Important, {
					error: String((error as Error)?.message ?? error),
					path: file.path,
					reason: "merge failed",
				});
				fallback.push(file);
				surrendered.push(file.path);
			}
		}

		if (surrendered.length) await manifest.apply({ resolved: surrendered });
		return { fallback, inline, taken };
	}

	private async _onMergeResolved(
		catalog: Catalog,
		args: Parameters<RepositoryEvents["merge-resolved"]>[0],
	): Promise<void> {
		if (this._persistedResolutions.has(args.stateProvider)) return;
		if (args.state.value !== "mergeConflict" && args.state.value !== "stashConflict") return;

		const files = await args.stateProvider.convertToMergeResultContent(args.state.data.conflictFiles);
		const moves = pairBothMoved(files);
		const { articles, loose } = attachCompanions(moves.paired);
		const { inline } = await partitionArticleConflicts(
			[...moves.rest, ...loose.flatMap(moves.sourcesOf), ...articles],
			catalog,
			this._parseArticles(catalog),
		);
		await persistArticleConflicts(inline, args.repo.conflictManifest);
	}

	private async _resolveAllConflicts(
		catalog: ContextualCatalog,
		resolution: BulkGitConflictResolution,
	): Promise<void> {
		const conflicts = await catalog.repo.conflictManifest?.getUnresolvedConflictRecords();
		if (!conflicts?.length) return;

		const parse = this._parseArticles(catalog);
		const resolved = await asyncUtils.mapAsync(conflicts, async (conflict) => {
			const article = itemAtItemPath<Article>(catalog, catalog.getItemRefPath(new Path(conflict.path)));
			if (!article) return null;
			const editTree = await parse(article, await article.getContent());
			const changed = resolveUnresolvedGitConflicts(editTree, resolution);
			return { article, changed, editTree };
		});

		for (const item of resolved) {
			if (!item || item.changed === 0) continue;
			const { article, editTree } = item;
			const context = await this._parserContextFactory.fromArticle(
				article,
				catalog,
				convertContentToUiLanguage(catalog.ctx.contentLanguage || catalog.props.language),
			);
			const markdown = await this._formatter.render(editTree, context);
			await article.updateContent(markdown);
			await article.parsedContent.write(async () => this._parser.parse(await article.getContent(), context));
			await article.events.emit("item-update-content", { item: article });
		}
	}
}
