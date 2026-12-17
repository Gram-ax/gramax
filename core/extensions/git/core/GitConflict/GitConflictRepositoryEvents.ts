import type { UnsubscribeToken } from "@core/Event/EventEmitter";
import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import type { UpdateItemProps } from "@core/FileStructue/Item/Item";
import { pullGitLfsObjects } from "@core/GitLfs/logic/pullGitLfsObjects";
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
import ingestArticleConflict, { type IngestedConflict } from "@ext/git/core/GitConflict/logic/ingestArticleConflict";
import { isFileConflict, isPlacementOpen } from "@ext/git/core/GitConflict/logic/isOpenConflict";
import materializeIncomingResources from "@ext/git/core/GitConflict/logic/materializeIncomingResources";
import { catalogKnowsProperty } from "@ext/git/core/GitConflict/logic/mergeProperties";
import isMineDeletion from "@ext/git/core/GitConflict/logic/mineDeletion";
import pairBothMoved, { attachCompanions } from "@ext/git/core/GitConflict/logic/pairBothMoved";
import partitionArticleConflicts from "@ext/git/core/GitConflict/logic/partitionArticleConflicts";
import persistArticleConflicts from "@ext/git/core/GitConflict/logic/persistArticleConflicts";
import pruneResolvedArticleConflicts from "@ext/git/core/GitConflict/logic/pruneResolvedArticleConflicts";
import relocateMovedArticleResources from "@ext/git/core/GitConflict/logic/relocateMovedArticleResources";
import type {
	ArticleConflictRecord,
	ArticlePropertyUpdate,
	ConflictManifestMutation,
} from "@ext/git/core/GitConflict/model/ArticleConflict";
import type { RepositoryEvents } from "@ext/git/core/Repository/Repository";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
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
	catalog: Catalog;
	gvc: Catalog["repo"]["gvc"];
	gvcTokens: UnsubscribeToken[];
	repoTokens: UnsubscribeToken[];
};

const hasFrozenConflictData = (files: GitMergeResultArticleConflict[]): boolean =>
	files.every(
		(file) => Boolean(file.incomingCommit) && "base" in file && "mineFallback" in file && "incoming" in file,
	);

const buildConflictRecord = (
	file: GitMergeResultArticleConflict,
	existing?: ArticleConflictRecord,
): ArticleConflictRecord => {
	const incoming: ArticleConflictRecord = {
		base: file.base ?? null,
		incoming: file.incoming ?? null,
		incomingChange: file.incomingChange,
		incomingCommit: file.incomingCommit!,
		mineFallback: file.mineFallback ?? null,
		operationId: `${file.incomingCommit!.oid}:${file.path}`,
		path: file.path,
		properties: [],
		...(file.placement ? { placement: file.placement } : {}),
		unresolvedCount: file.unresolvedCount,
	};
	if (!existing) return incoming;
	return {
		...incoming,
		base: existing.base,
		materializedResources: existing.materializedResources ?? incoming.materializedResources,
		placement: existing.placement ?? incoming.placement,
		properties: existing.properties,
		relocatedResources: existing.relocatedResources ?? incoming.relocatedResources,
	};
};

/** What the ingest did with the files it was handed: what stays open, what the merge editor keeps, and
 * every path the article took over — the ones it settled outright included, because git lists those as
 * conflicted until the repository state is told otherwise. */
type IngestResult = {
	catalog: Catalog;
	inline: GitMergeResultArticleConflict[];
	fallback: GitMergeResultContent[];
	taken: string[];
};

export default class GitConflictRepositoryEvents implements EventHandlerCollection {
	private _refs: UnsubscribeToken[] = [];
	private _repoSubscriptions = new WeakMap<Catalog["repo"], RepositorySubscription>();
	private _catalogRepo = new WeakMap<Catalog, Catalog["repo"]>();
	private _persistedResolutions = new WeakSet<RepositoryStateProvider>();

	constructor(
		private _fs: FileStructure,
		private _parser: MarkdownParser,
		private _formatter: MarkdownFormatter,
		private _parserContextFactory: ParserContextFactory,
		private _rp?: RepositoryProvider,
	) {}

	mount(): void {
		this._refs.push(
			this._fs.events.on("catalog-read", ({ catalog }) => {
				this._refs.push(catalog.events.on("repository-set", ({ catalog }) => this._attach(catalog)));
				this._attach(catalog);
			}),
		);
	}

	private _subscribeGvc(repo: Catalog["repo"], gvc: Catalog["repo"]["gvc"]): UnsubscribeToken[] {
		return [
			gvc.events.on("reset", async (args) => {
				if (args.reason !== "discard" || args.paths.length === 0) return;
				const state = await repo.getState?.();
				if (state?.discardConflicts) {
					await state.discardConflicts(args.paths);
					return;
				}
				await repo.conflictManifest?.apply({ remove: args.paths.map((path) => path.value) });
				await finalizeConflictOperation(repo, null);
			}),
		];
	}

	private _attach(catalog: Catalog): void {
		const repo = catalog.repo;
		const gvc = repo?.gvc;
		if (hasScopeSeparator(catalog.basePath.value)) return;

		const previousRepo = this._catalogRepo.get(catalog);
		if (previousRepo && (previousRepo !== repo || !gvc)) {
			const previous = this._repoSubscriptions.get(previousRepo);
			if (previous?.catalog === catalog) {
				previous.repoTokens.forEach((token) => previousRepo.events.off(token));
				previous.gvcTokens.forEach((token) => previous.gvc.events.off(token));
				this._repoSubscriptions.delete(previousRepo);
			}
		}

		if (!repo || !gvc) {
			this._catalogRepo.delete(catalog);
			return;
		}

		const existing = this._repoSubscriptions.get(repo);
		if (existing) {
			if (existing.gvc !== gvc) {
				existing.gvcTokens.forEach((token) => existing.gvc.events.off(token));
				existing.gvc = gvc;
				existing.gvcTokens = this._subscribeGvc(repo, gvc);
			}
			if (existing.catalog === catalog) return;
			existing.catalog = catalog;
			this._catalogRepo.set(catalog, repo);
			void this._reconcileOpenConflicts(catalog);
			return;
		}

		const subscription: RepositorySubscription = {
			catalog,
			gvc,
			gvcTokens: this._subscribeGvc(repo, gvc),
			repoTokens: [],
		};
		subscription.repoTokens = [
			repo.events.on("conflicts-detected", (args) => this._onConflictsDetected(subscription.catalog, args)),
			repo.events.on("merge-resolved", (args) => this._onMergeResolved(subscription.catalog, args)),
			repo.events.on("resolve-git-conflicts", (args) => this._resolveAllConflicts(args.catalog, args.resolution)),
			repo.events.on("before-publish", (args) => finalizeConflictOperation(args.repo, args.sourceData)),
			repo.events.on("before-git-change", (args) =>
				finalizeConflictOperation(args.repo, args.sourceData, { only: "stash" }),
			),
		];
		this._repoSubscriptions.set(repo, subscription);
		this._catalogRepo.set(catalog, repo);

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
		const known = await files.mapAsync(
			async (file) =>
				!file.path.endsWith(".md") ||
				Boolean(await itemAtItemPath(catalog, catalog.getItemRefPath(new Path(file.path)))),
		);
		const currentCatalog = known.includes(false) ? await catalog.update() : catalog;
		const { fallback, inline } = await partitionArticleConflicts(
			[...moves.rest, ...loose.flatMap(moves.sourcesOf), ...paired],
			currentCatalog,
			this._parseArticles(currentCatalog),
		);
		const manifest = args.repo.conflictManifest;
		if (inline.length > 0 && (!manifest || !hasFrozenConflictData(inline))) return;

		const merged =
			inline.length > 0
				? await this._mergeInlineConflicts(currentCatalog, inline, manifest!)
				: { catalog: currentCatalog, fallback: [], inline: [], taken: [] };
		inline.length = 0;
		inline.push(...merged.inline);
		const placed = await this._standAtMinePlace(merged.catalog, paired, merged.taken);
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
		if (merged.taken.length === 0 || args.mutable.mergeData.length > 0) return;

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
	private async _writeDeletedByMe(
		catalog: Catalog,
		manifest: ConflictManifestProvider,
		record: ArticleConflictRecord,
	): Promise<boolean> {
		if (!record.incoming) return false;
		const snapshot = await manifest.readSnapshot(record.incoming);
		if (snapshot.kind !== "available") return false;

		const repo = catalog.repo;
		await repo.fileProvider.write(repo.path.join(new Path(record.path)), snapshot.content);
		return true;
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
		initialCatalog: Catalog,
		files: GitMergeResultArticleConflict[],
		manifest: ConflictManifestProvider,
	): Promise<IngestResult> {
		let catalog = initialCatalog;
		const inline: GitMergeResultArticleConflict[] = [];
		const fallback: GitMergeResultContent[] = [];
		const taken: string[] = [];
		const upserts: ArticleConflictRecord[] = [];
		const propertyUpdates: ArticlePropertyUpdate[] = [];
		const relocatedResourceUpdates: NonNullable<ConflictManifestMutation["relocatedResources"]> = [];
		const preExistingSurrendered: string[] = [];
		const pendingWrites: {
			article: Article;
			context: Awaited<ReturnType<ParserContextFactory["fromArticle"]>>;
			file: GitMergeResultArticleConflict;
			ingested: IngestedConflict;
			markdown: string;
			unresolved: number;
		}[] = [];
		const existingRecords = (await manifest.read()).files;
		const existingArticleRecord = (path: string) => {
			const record = existingRecords[path];
			return record && !isFileConflict(record) ? record : undefined;
		};
		const recordsByPath = new Map(
			files.map((file) => [file.path, buildConflictRecord(file, existingArticleRecord(file.path))]),
		);

		let restoredAny = false;
		for (const file of files) {
			const record = recordsByPath.get(file.path)!;
			if (!isMineDeletion(record)) continue;
			if (await itemAtItemPath(catalog, catalog.getItemRefPath(new Path(file.path)))) continue;
			if (await this._writeDeletedByMe(catalog, manifest, record)) restoredAny = true;
		}
		if (restoredAny) catalog = await catalog.update();

		const surrender = (file: GitMergeResultArticleConflict) => {
			fallback.push(file);
			if (existingArticleRecord(file.path)) preExistingSurrendered.push(file.path);
		};

		for (const file of files) {
			const article = await itemAtItemPath<Article>(catalog, catalog.getItemRefPath(new Path(file.path)));
			const record = recordsByPath.get(file.path)!;
			if (isMineDeletion(record)) {
				if (article) {
					upserts.push({ ...record, unresolvedCount: 1 });
					addEvent("deleted-by-me", Level.Important, { path: file.path });
					taken.push(file.path);
					inline.push({ ...file, unresolvedCount: 1 });
					continue;
				}
			}
			if (!article) {
				addEvent("fallback", Level.Important, {
					path: file.path,
					reason: "no article",
				});
				surrender(file);
				continue;
			}

			if (isIncomingDeletion(record)) {
				upserts.push({ ...record, unresolvedCount: 1 });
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
				const relocated = await relocateMovedArticleResources({
					collectResources: async (markdown) => {
						const sideContext = createPrivateParserContext(context);
						await this._parser.editParse(markdown, sideContext);
						return sideContext?.getResourceManager?.()?.resources ?? [];
					},
					fp: catalog.repo.fileProvider,
					manifest,
					record,
					repoPath: catalog.repo.path,
				});
				if (relocated.length) {
					relocatedResourceUpdates.push({ path: record.path, resources: relocated });
				}
				const ingested = await ingestArticleConflict(
					file.content,
					record,
					manifest,
					(markdown) => this._parser.editParse(markdown, createPrivateParserContext(context)),
					getSchema(),
					catalogKnowsProperty(catalog.props.properties),
				);
				if (!ingested) {
					addEvent("fallback", Level.Important, { path: file.path, reason: "a side is missing" });
					surrender(file);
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
					surrender(file);
					continue;
				}

				const unresolved = ingested.conflicts + ingested.properties.length + (isPlacementOpen(record) ? 1 : 0);
				upserts.push({ ...record, properties: ingested.properties, unresolvedCount: unresolved });
				propertyUpdates.push({ path: file.path, properties: ingested.properties });
				pendingWrites.push({ article, context, file, ingested, markdown, unresolved });
				taken.push(file.path);
				if (unresolved > 0) inline.push({ ...file, unresolvedCount: unresolved });
			} catch (error) {
				addEvent("fallback", Level.Important, {
					error: String((error as Error)?.message ?? error),
					path: file.path,
					reason: "merge failed",
				});
				surrender(file);
			}
		}

		const mutation: ConflictManifestMutation = {};
		if (upserts.length) mutation.upsert = upserts;
		if (propertyUpdates.length) mutation.properties = propertyUpdates;
		if (relocatedResourceUpdates.length) mutation.relocatedResources = relocatedResourceUpdates;
		if (preExistingSurrendered.length) mutation.resolved = preExistingSurrendered;
		if (
			upserts.length ||
			propertyUpdates.length ||
			relocatedResourceUpdates.length ||
			preExistingSurrendered.length
		) {
			await manifest.apply(mutation);
		}

		const writeFailedExisting: string[] = [];
		const writeFailedExistingProperties: ArticlePropertyUpdate[] = [];
		const writeFailedFresh: string[] = [];
		const writeFailedRestoreFile: ArticleConflictRecord[] = [];
		for (const { article, context, file, ingested, markdown, unresolved } of pendingWrites) {
			try {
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
			} catch (error) {
				addEvent("fallback", Level.Important, {
					error: String((error as Error)?.message ?? error),
					path: file.path,
					reason: "merge failed",
				});
				fallback.push(file);
				const takenIndex = taken.indexOf(file.path);
				if (takenIndex !== -1) taken.splice(takenIndex, 1);
				if (unresolved > 0) {
					const inlineIndex = inline.findIndex((item) => item.path === file.path);
					if (inlineIndex !== -1) inline.splice(inlineIndex, 1);
				}
				const existing = existingRecords[file.path];
				if (existing && !isFileConflict(existing)) {
					writeFailedExisting.push(file.path);
					writeFailedExistingProperties.push({ path: file.path, properties: existing.properties });
				} else if (existing && isFileConflict(existing)) {
					writeFailedRestoreFile.push(existing);
				} else {
					writeFailedFresh.push(file.path);
				}
			}
		}

		if (writeFailedExisting.length || writeFailedFresh.length || writeFailedRestoreFile.length) {
			const rollback: ConflictManifestMutation = {};
			if (writeFailedRestoreFile.length) rollback.upsert = writeFailedRestoreFile;
			if (writeFailedExistingProperties.length) rollback.properties = writeFailedExistingProperties;
			if (writeFailedExisting.length) rollback.resolved = writeFailedExisting;
			if (writeFailedFresh.length) rollback.remove = writeFailedFresh;
			await manifest.apply(rollback);
		}

		return { catalog, fallback, inline, taken };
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
			const article = await itemAtItemPath<Article>(catalog, catalog.getItemRefPath(new Path(conflict.path)));
			if (!article) return null;
			const editTree = await parse(article, await article.getContent());
			const changed = resolveUnresolvedGitConflicts(editTree, resolution);
			return { article, changed, conflict, editTree };
		});

		for (const item of resolved) {
			if (!item || item.changed === 0) continue;
			const { article, conflict, editTree } = item;
			const context = await this._parserContextFactory.fromArticle(
				article,
				catalog,
				convertContentToUiLanguage(catalog.ctx.contentLanguage || catalog.props.language),
			);
			if (resolution === "incoming" && catalog.repo.fileProvider) {
				const materialized = await materializeIncomingResources({
					fp: catalog.repo.fileProvider,
					pullLfs:
						this._rp && catalog.ctx
							? async (sourceRepoPath, commitOid) => {
									await pullGitLfsObjects({
										catalog,
										ctx: catalog.ctx,
										paths: [sourceRepoPath],
										rp: this._rp,
										scope: { commit: commitOid },
									});
								}
							: undefined,
					record: conflict,
					repo: catalog.repo,
					tree: editTree,
				});
				if (materialized.length) {
					await catalog.repo.conflictManifest?.apply({
						materializedResources: [{ path: conflict.path, resources: materialized }],
					});
				}
			}
			const markdown = await this._formatter.render(editTree, context);
			await article.updateContent(markdown);
			await article.parsedContent.write(async () => this._parser.parse(await article.getContent(), context));
			await article.events.emit("item-update-content", { item: article });
		}
	}
}
