import {
	articleDependency,
	catalogSettingsDependency,
	changedSince,
	type Dependencies,
	type Dependency,
	fileDependency,
	fragmentDependency,
	materialDependencyEvidence,
	replayDependencies,
	stableJson,
	templateDependency,
	templateKeyParts,
	vouchesFor,
} from "@core/ContentCache/Dependency";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { resolveResourceReadSource } from "@core/FileProvider/ResourceReadSource";
import type { Article, ArticleProps, Content } from "@core/FileStructue/Article/Article";
import { leadingHeader } from "@core/FileStructue/Article/leadingHeader";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { XxHash } from "@core/Hash/Hasher";
import { type ArticleLinks, lastingLinksOfParse } from "@core/Resource/ArticleRelations";
import type ResourceManager from "@core/Resource/ResourceManager";
import DbDiagram from "@core-ui/DbDiagram";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import { hasNotReadyScope, type ResolvedArticle } from "@ext/articleProvider/logic/ArticleScopes";
import type UiLanguage from "@ext/localization/core/model/Language";
import { resolveLanguage } from "@ext/localization/core/model/Language";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import type { ParsingPurpose } from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import { createPrivateParserContext } from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import type { FragmentReference } from "@ext/markdown/elements/fragment/edit/model/types";
import { getFragmentLegacyPath } from "@ext/markdown/elements/fragment/logic/getFragmentLegacyPath";
import getFragmentScope from "@ext/markdown/elements/fragment/logic/getFragmentScope";
import { parseFragment } from "@ext/markdown/elements/fragment/logic/resolveFragment";
import linkCreator from "@ext/markdown/elements/link/render/logic/linkCreator";
import type { PropertyValue } from "@ext/properties/models";
import { type CachedSearchArticle, type ParseCache, toCached } from "@ext/serach/modulith/cache/SearchCaches";
import { extractTextsSvg } from "@ext/serach/modulith/parsing/extractTextsSvg";
import { getArticleId, getResourceArticleId } from "@ext/serach/modulith/parsing/getArticleId";
import type { PdfIndexPass } from "@ext/serach/modulith/parsing/PdfIndexPass";
import { pullLfsObjectForParse } from "@ext/serach/modulith/parsing/pullLfsObjectForParse";
import RemoteSearchArticleContentParser from "@ext/serach/modulith/parsing/RemoteSearchArticleContentParser";
import SearchArticleContentParser from "@ext/serach/modulith/parsing/SearchArticleContentParser";
import { collectFragmentUsageChains } from "@ext/serach/modulith/parsing/SearchArticleContentParserJSONBase";
import {
	getResourceParseFormat,
	RESOURCE_PARSE_PARALLEL_LIMIT,
	type ResourceParseClient,
	ResourceParseError,
	type ResourceParseFileArgs,
	type ResourceParseFileResult,
	type ResourceParseFormat,
} from "@ext/serach/modulith/resourceParse/ResourceParseClient";
import type {
	RemoteSearchArticle,
	SearchArticle,
	SearchArticleArticleMetadata,
	SearchArticleFileMetadata,
	SearchArticleItemMetadata,
	SearchArticleItems,
} from "@ext/serach/modulith/SearchArticle";
import type { FoundArticle } from "@ext/serach/modulith/search/ModulithSearchClient";
import { getLang } from "@ext/serach/modulith/utils/getLang";
import { getTransferableBuffer } from "@ext/serach/modulith/utils/getTransferableBuffer";
import { releaseBuffer } from "@ext/serach/modulith/utils/releaseBuffer";
import type { MaterialUsageTarget } from "@ext/serach/Searcher";
import type { TableDB } from "@ext/tableDB/table";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import { ArticleItemCollector, type Article as ModulithArticle } from "@ics/article-search/article";
import { AggregateProgress, type MultiLock, type ProgressCallback, SemaphoreLock } from "@ics/article-search-utils";
import { getPluginParseSignature } from "@plugins/store";
import type { JSONContent } from "@tiptap/core";
import { LRUCache } from "lru-cache";
import type { SemVer } from "semver";

/**
 * Lives until every attachment of the catalog is parsed, which takes minutes on a large catalog. So it keeps the
 * resource manager and not the parsed article: the parse trees of all its articles would stay in memory as long.
 */
export type ResourcesInfo = {
	fp: FileProvider;
	article: Article;
	resources: Path[];
	resourceManager: ResourceManager;
	properties: Record<string, unknown>;
};

type ArticleForSearch = {
	searchArticle: ModulithArticle<SearchArticleArticleMetadata, SearchArticleItemMetadata>;
	remoteSearchArticle?: RemoteSearchArticle;
	resources: Path[];
	resourceManager: () => Promise<ResourceManager>;
	/** The parse could not read everything it rests on: the article is indexed as far as it could be. */
	incomplete?: boolean;
};

type DrawioResource = { dependency: Dependency; texts: string[]; incomplete: boolean };
type DrawioResources = LRUCache<string, DrawioResource, () => Promise<DrawioResource>>;

export type CatalogNameWithSearchArticle = [string, SearchArticle[]];

export interface SearchArticleParserOptions {
	parser: MarkdownParser;
	parserContextFactory: ParserContextFactory;
	resourceParseClient: ResourceParseClient | undefined;
	remoteVersion?: SemVer;
	tablesManager: TableDB;
	/** Without one a cached parse lives no longer than the process: see `buildIdentity`. */
	buildIdentity?: string;
}

const PROCESS_RUN = Math.random().toString(36).slice(2);

// A resource of a format that is not parsed is indexed by its name only and never read.
const NAME_ONLY_HASH = "name";
// A resource whose parsing timed out or lost its worker stores "retry:<attempts>", which never matches, so the next
// update parses it again. After the last attempt its content hash is stored and it stays name-only until it changes.
const RETRY_PREFIX = "retry:";
const MAX_PARSE_ATTEMPTS = 3;
const retryCount = (storedHash: string | undefined) =>
	storedHash?.startsWith(RETRY_PREFIX) ? Number(storedHash.slice(RETRY_PREFIX.length)) || 0 : 0;

// Bump a version when its parser starts producing different items, so unchanged files are parsed again.
// PDF keeps the bare content hash that indexes built before versioning already store.
const PARSER_VERSION: Record<ResourceParseFormat, number> = { pdf: 0, docx: 1, spreadsheet: 1, presentation: 1 };

const hashPrefix = (format: ResourceParseFormat) =>
	PARSER_VERSION[format] ? `${format}@${PARSER_VERSION[format]}:` : "";

const toStoredHash = (format: ResourceParseFormat, contentHash: string) => hashPrefix(format) + contentHash;

// The content hash the worker can compare with, or nothing when the stored one came from another parser.
const toContentHash = (format: ResourceParseFormat, storedHash: string | undefined) => {
	const prefix = hashPrefix(format);
	if (!storedHash || storedHash === NAME_ONLY_HASH || storedHash.startsWith(RETRY_PREFIX)) return undefined;
	if (!prefix) return storedHash.includes(":") ? undefined : storedHash;
	return storedHash.startsWith(prefix) ? storedHash.slice(prefix.length) : undefined;
};

export class SearchArticleParser {
	private readonly _mainThreadResourceLock = new SemaphoreLock(RESOURCE_PARSE_PARALLEL_LIMIT);

	constructor(private readonly _options: SearchArticleParserOptions) {}

	async getSearchArticles(
		wsPath: WorkspacePath,
		fp: FileProvider,
		catalog: ReadonlyCatalog,
		articles: Article[],
		withResources: boolean,
		withRemote?: boolean,
		progressCallback?: ProgressCallback,
		cache?: ParseCache,
	): Promise<{
		searchArticles: SearchArticle[];
		resourcesInfo: ResourcesInfo[];
		remoteSearchArticles?: RemoteSearchArticle[];
		incomplete: boolean;
	}> {
		let incomplete = false;
		const resourcesEnabled = withResources && cache?.purpose !== "material-usages";
		const remoteEnabled = withRemote && cache?.purpose !== "material-usages";
		const searchArticlesByPath: Map<string, SearchArticle> = new Map();
		const remoteSearchArticlesByPath: Map<string, RemoteSearchArticle> | undefined = remoteEnabled
			? new Map()
			: undefined;
		const resourcesInfo: ResourcesInfo[] = [];
		const drawio = new LRUCache<string, DrawioResource, () => Promise<DrawioResource>>({
			max: 128,
			maxSize: 4 * 1024 * 1024,
			sizeCalculation: ({ texts }) => 256 + texts.reduce((size, text) => size + 32 + text.length * 2, 0),
			fetchMethod: (_key, _stale, { context }) => context(),
			ignoreFetchAbort: true,
		});

		const aggProgress = new AggregateProgress({
			progress: {
				count: articles.length,
			},
			onChange: (p) => progressCallback?.(p),
		});

		await articles.mapAsync(async (article, i) => {
			const forSearch = await this._articleForSearch(
				wsPath,
				fp,
				catalog,
				article,
				resourcesEnabled && this._options.resourceParseClient != null,
				remoteEnabled,
				aggProgress.getProgressCallback(i),
				cache,
				drawio,
			);
			const { searchArticle, remoteSearchArticle, resources, resourceManager } = forSearch;
			if (forSearch.incomplete) incomplete = true;

			searchArticlesByPath.set(article.logicPath, searchArticle);
			if (remoteSearchArticle) {
				remoteSearchArticlesByPath?.set(article.logicPath, remoteSearchArticle);
			}

			if (resourcesEnabled) {
				resourcesInfo[i] = {
					fp,
					article,
					resources,
					resourceManager: await resourceManager(),
					properties: searchArticle.metadata.properties,
				};
			}
		});

		const searchArticles: SearchArticle[] = [];
		const remoteSearchArticles: RemoteSearchArticle[] | undefined = remoteEnabled ? [] : undefined;

		articles.forEach((article) => {
			const searchArticle = searchArticlesByPath.get(article.logicPath);
			if (!article.parent || !searchArticlesByPath.has(article.parent.logicPath))
				searchArticles.push(searchArticle);
			else searchArticlesByPath.get(article.parent.logicPath).children.push(searchArticle);

			if (!remoteSearchArticles) return;
			const remoteSearchArticle = remoteSearchArticlesByPath?.get(article.logicPath);
			if (!remoteSearchArticle) return;

			if (!article.parent || !remoteSearchArticlesByPath?.has(article.parent.logicPath))
				remoteSearchArticles.push(remoteSearchArticle);
			else remoteSearchArticlesByPath?.get(article.parent.logicPath)?.children.push(remoteSearchArticle);
		});

		return { searchArticles, resourcesInfo, remoteSearchArticles, incomplete };
	}

	async parseResourceArticles(
		resources: Path[],
		rm: ResourceManager,
		fp: FileProvider,
		wsPath: WorkspacePath,
		article: Article<ArticleProps>,
		catalog: ReadonlyCatalog,
		properties: Record<string, unknown>,
		payloads: FoundArticle<SearchArticleFileMetadata>[],
		resLock: MultiLock,
		progressCallback?: ProgressCallback,
		pdfs?: PdfIndexPass,
	): Promise<{
		searchArticles: ModulithArticle<SearchArticleFileMetadata, SearchArticleItemMetadata>[];
		unchangedResources: string[];
	}> {
		const aggProgress = new AggregateProgress({
			progress: {
				count: resources.length,
			},
			onChange: (p) => progressCallback?.(p),
		});

		const articleId = getArticleId(wsPath, article.logicPath);
		const hashById = new Map<string, string>(payloads.map((x) => [x.id, x.metadata.hash]));

		const unchangedResources: string[] = [];
		const searchArticles = (
			await resources.mapAsync<ModulithArticle<SearchArticleFileMetadata, SearchArticleItemMetadata>>(
				async (x, i) => {
					const pc = aggProgress.getProgressCallback(i);
					const release = await resLock.lock(`${catalog.name}#${x.nameWithExtension}`);
					try {
						const client = this._options.resourceParseClient;
						if (!client) return null;

						const format = getResourceParseFormat(x.extension);
						const id = getResourceArticleId(wsPath, article.logicPath, x.nameWithExtension);
						const exHash = hashById.get(id);
						let hash: string;
						let items: SearchArticleItems | undefined;

						if (!format) {
							if (!(await rm.exists(x))) return null;
							if (exHash === NAME_ONLY_HASH) {
								unchangedResources.push(id);
								return null;
							}
							hash = NAME_ONLY_HASH;
						} else {
							let contentHash: string | undefined;
							try {
								const knownHash = toContentHash(format, exHash);
								const parse = async () => {
									if (!client.parseResourceFile)
										return this._parseResourceOnMainThread(
											client,
											rm,
											x,
											{ articleId: id, title: x.nameWithExtension, format, knownHash },
											pc,
										);
									const fallbackPath = getFragmentLegacyPath(rm.basePath, rm.rootPath)?.(x);
									const readable = (await rm.resolveStored(x))?.absolutePath ?? rm.getAbsolutePath(x);
									// HOTFIX STOPGAP (release/2026.11), see pullLfsObjectForParse: develop resolves LFS in the resource layer
									await pullLfsObjectForParse(catalog, fp, readable);
									return client.parseResourceFile!(
										{
											source: resolveResourceReadSource(
												fp,
												fallbackPath ? [readable, fallbackPath] : [readable],
											),
											articleId: id,
											title: x.nameWithExtension,
											format,
											knownHash,
										},
										pc,
									);
								};
								const result =
									format === "pdf" && pdfs
										? await pdfs.parse(
												(await rm.getReadableAbsolutePath(x)).value,
												id,
												x.nameWithExtension,
												knownHash,
												parse,
											)
										: await parse();
								if (!result) return null;
								contentHash = result.hash;
								items = result.items;
							} catch (e) {
								// A file that fails to parse is still found by its name. A broken file keeps its content hash, so
								// the next update does not parse it again; a timeout or a lost worker is retried a few times.
								addEvent("parse-failed", Level.Commands, {
									catalog: catalog.name,
									file: x.nameWithExtension,
									error: String(e),
								});
								contentHash =
									e instanceof ResourceParseError ? (e.contentHash ?? contentHash) : undefined;
								if (!contentHash && retryCount(exHash) + 1 >= MAX_PARSE_ATTEMPTS) {
									const data = await rm.getContent(x).catch((): undefined => undefined);
									if (!data) return null;
									contentHash = String(XxHash.single(data));
								}
							}
							hash = contentHash
								? toStoredHash(format, contentHash)
								: `${RETRY_PREFIX}${retryCount(exHash) + 1}`;
							if (exHash === hash) {
								unchangedResources.push(id);
								return null;
							}
						}

						items ??= new ArticleItemCollector<SearchArticleItemMetadata>(id, x.nameWithExtension).finish();

						return {
							id,
							title: x.nameWithExtension,
							children: [],
							items,
							metadata: {
								type: "file" as const,
								id,
								hash,
								articleId,
								wsPath,
								catalogId: catalog.name,
								lang: getLang(
									article.logicPath,
									catalog.props.language,
									catalog.props.supportedLanguages,
								),
								properties,
								refPath: article.ref.path.value,
							},
						};
					} catch (e) {
						addEvent("index-failed", Level.Commands, {
							catalog: catalog.name,
							file: x.nameWithExtension,
							error: String(e),
						});
						return null;
					} finally {
						pc(1);
						release();
					}
				},
			)
		).filter((x) => x != null);

		return {
			searchArticles,
			unchangedResources,
		};
	}

	/** What a parse comes out of besides the article's sources: a cached parse made under another recipe is stale. */
	async recipe(withResources: boolean, withRemote: boolean, language: UiLanguage): Promise<string> {
		return [
			this._options.buildIdentity ?? PROCESS_RUN,
			"search-article@5",
			"tab-properties:1",
			language,
			getPluginParseSignature(),
			(await this._options.parserContextFactory.getDiagramRendererServerUrl()) ?? "",
			withResources && this._options.resourceParseClient != null,
			(withRemote && this._options.remoteVersion?.version) || "",
		].join("\n");
	}

	async linksStillMatch(
		catalog: ReadonlyCatalog,
		article: Article,
		language: UiLanguage,
		links?: ArticleLinks,
	): Promise<boolean> {
		// Cross-catalog tree targets require a fresh parse before their resources can be reused.
		if (!links) return false;
		if (!links.treeTargets?.length) return true;
		const context = await this._options.parserContextFactory.fromArticle(article, catalog, language);
		for (const target of links.treeTargets) {
			const current = await linkCreator.getLink(target.href, context);
			if (current.resourcePath?.value !== target.path || Boolean(current.isFile) !== target.file) return false;
		}
		return true;
	}

	async terminate(): Promise<void> {
		await this._options.resourceParseClient?.terminate();
	}

	// The slot is taken before the read: a file read ahead of a free worker waits for it in memory.
	private async _parseResourceOnMainThread(
		client: ResourceParseClient,
		rm: ResourceManager,
		resource: Path,
		{ articleId, title, format, knownHash }: Omit<ResourceParseFileArgs, "source">,
		progressCallback: ProgressCallback,
	): Promise<ResourceParseFileResult | null> {
		const release = await this._mainThreadResourceLock.lock();
		try {
			const data = await rm.getContent(resource);
			if (!data) return null;
			const hash = String(XxHash.single(data));
			if (knownHash === hash) {
				// After a reload the unchanged files are read back to back: each one goes as soon as it is hashed
				const buffer = getTransferableBuffer(data);
				if (buffer) releaseBuffer(buffer);
				return { hash, items: undefined };
			}

			try {
				const items = await client.parseResource(articleId, title, format, data, progressCallback);
				return { hash, items: items ?? undefined };
			} catch (error) {
				if (error instanceof ResourceParseError && !error.contentHash)
					throw new ResourceParseError(error.message, { cause: error }, hash);
				throw error;
			}
		} finally {
			release();
		}
	}

	/**
	 * From the cache when nothing the article was built from has changed, parsed and put there otherwise. A share of
	 * the hits is parsed again from scratch: a complete fresh parse other than the entry, from the same sources,
	 * replaces it and is reported as stale.
	 */
	private async _articleForSearch(
		wsPath: WorkspacePath,
		fp: FileProvider,
		catalog: ReadonlyCatalog,
		article: Article,
		withResources: boolean,
		withRemote: boolean | undefined,
		progressCallback: ProgressCallback,
		cache: ParseCache | undefined,
		drawio: DrawioResources,
	): Promise<ArticleForSearch> {
		const id = getArticleId(wsPath, article.logicPath);
		const language = cache?.language ?? resolveLanguage();
		const purpose = cache?.purpose ?? "fulltext";
		const existing = cache && !cache.fromScratch && (await cache.entries.take(id, cache.check));
		const hasCapability = Boolean(
			existing?.capability && (purpose === "material-usages" || existing.capability === "fulltext"),
		);
		// The index, not the cache, says what it holds: one built anew, one that fell back to memory, holds nothing.
		const targetChanged =
			purpose === "fulltext" &&
			hasCapability &&
			!(await this.linksStillMatch(catalog, article, language, existing.links));
		const cached =
			hasCapability &&
			!targetChanged &&
			(purpose === "material-usages" ||
				(existing.itemsHash !== undefined && cache.indexed?.get(id) === existing.itemsHash))
				? existing
				: undefined;
		if (cached && !cache.watchdogChecks(id)) {
			progressCallback(1);
			return this._fromCache(wsPath, catalog, article, cached, withRemote, language);
		}

		const created = await this.createSearchArticle(
			wsPath,
			fp,
			catalog,
			article,
			withResources,
			withRemote,
			progressCallback,
			language,
			Boolean(cached || targetChanged || cache?.fromScratch),
			purpose,
			drawio,
		);
		const {
			searchArticle,
			remoteSearchArticle,
			resources,
			parsedContent,
			dependencies,
			fragmentErrors,
			materialChains,
			materialUsagesAvailable,
		} = created;
		const links = purpose === "fulltext" ? lastingLinksOfParse(parsedContent) : undefined;
		const parsed = toCached(
			searchArticle.title,
			searchArticle.items,
			remoteSearchArticle?.items,
			resources,
			fragmentErrors,
			materialChains,
			purpose,
			links,
		);
		searchArticle.itemsHash = parsed.itemsHash;
		cache?.onParsed?.(id, { value: parsed, dependencies, materialUsagesAvailable });
		if (cached && cached.capability === purpose) {
			// A check that could not read everything, a diagram server that did not answer, proves nothing.
			if (!dependencies.complete)
				return { ...this._fromCache(wsPath, catalog, article, cached, withRemote, language), incomplete: true };
			if (stableJson(parsed) !== stableJson(cached)) {
				// A source that changed after the pass checked the entry, a pull mid-pass, is no lie of the cache.
				if (!changedSince(cache.entries.dependenciesOf(id) ?? [], dependencies.list)) cache.stale.push(id);
				cache.entries.put(id, parsed, dependencies);
			}
		} else if (
			cached?.capability !== "fulltext" &&
			(dependencies.complete || existing?.capability !== "material-usages")
		)
			cache?.entries.put(id, parsed, dependencies);
		const parsedResources = parsedContent?.parsedContext.getResourceManager();
		return {
			searchArticle,
			remoteSearchArticle,
			resources,
			resourceManager: async () => parsedResources ?? (await this._resourceManagerOf(catalog, article, language)),
			incomplete: !dependencies.complete,
		};
	}

	private _fromCache(
		wsPath: WorkspacePath,
		catalog: ReadonlyCatalog,
		article: Article,
		cached: CachedSearchArticle,
		withRemote: boolean | undefined,
		language: UiLanguage,
	): ArticleForSearch {
		const id = getArticleId(wsPath, article.logicPath);
		const metadata = articleMetadata(wsPath, catalog, article);
		const remote = withRemote && this._options.remoteVersion && cached.remoteItems;
		return {
			searchArticle: { id, title: cached.title, children: [], keepIndexed: true, metadata },
			remoteSearchArticle: remote
				? { id, title: cached.title, children: [], items: remote, metadata }
				: undefined,
			resources: cached.resources.map((resource) => new Path(resource)),
			resourceManager: () => this._resourceManagerOf(catalog, article, language),
		};
	}

	/** The resource manager a parse of the article would have: Git LFS files included. */
	private async _resourceManagerOf(
		catalog: ReadonlyCatalog,
		article: Article,
		language: UiLanguage,
	): Promise<ResourceManager> {
		const context = await this._options.parserContextFactory.fromArticle(article, catalog, language);
		return createPrivateParserContext(context).getResourceManager();
	}

	async createSearchArticle(
		wsPath: WorkspacePath,
		fp: FileProvider,
		catalog: ReadonlyCatalog,
		article: Article,
		withResources: boolean,
		withRemote?: boolean,
		progressCallback?: ProgressCallback,
		language: UiLanguage = resolveLanguage(),
		fromScratch = false,
		purpose: ParsingPurpose = "fulltext",
		drawio?: DrawioResources,
	): Promise<{
		searchArticle: ModulithArticle<SearchArticleArticleMetadata, SearchArticleItemMetadata>;
		remoteSearchArticle?: RemoteSearchArticle;
		parsedContent: Content;
		resources: Path[];
		dependencies: Dependencies;
		fragmentErrors: string[];
		materialChains: MaterialUsageTarget["chain"][];
		materialUsagesAvailable: boolean;
	}> {
		const parseFromScratch = fromScratch || purpose === "material-usages";
		// From scratch, nothing comes from memory: fragments are parsed again, table schemas read again.
		const context = await this._options.parserContextFactory.fromArticle(
			article,
			catalog,
			language,
			parseFromScratch,
			purpose,
		);
		let materialUsagesAvailable = true;
		const markUnavailable = () => {
			materialUsagesAvailable = false;
		};
		const parsedContent = await this._parseArticleContent(article, context, catalog, false, markUnavailable);
		const fragmentErrors = new Set(fragmentErrorReasons(parsedContent?.tree));
		context.dependOn(catalogSettingsDependency(catalog));
		const title = parsedContent ? (leadingHeader(parsedContent) ?? article.getTitle()) : article.getTitle();

		const resources: Path[] = [];
		const materialChains = new Map<string, MaterialUsageTarget["chain"]>();
		const rememberChain = (chain: MaterialUsageTarget["chain"]) => {
			const key = JSON.stringify(chain.at(-1).material);
			if (!materialChains.has(key)) materialChains.set(key, chain);
		};
		const templateRead = context
			.dependencies()
			.list.find(
				(dependency) =>
					dependency.kind === "template" &&
					templateKeyParts(dependency.key).catalogName === catalog.name &&
					templateKeyParts(dependency.key).id === article.props.template,
			);
		const template = templateRead && materialDependencyEvidence(templateRead);
		const templateChain = template ? [template] : [];
		if (template) rememberChain(templateChain);

		const getFragmentItems = async ({ id, type }: FragmentReference, within?: ReadonlyCatalog) => {
			const lookedUpIn = within ?? catalog;
			const scope = getFragmentScope(type);
			const queriedScopes: string[] = [];
			const { resolved, unavailable } = await ArticleProvider.lookup(lookedUpIn, "fragment", id, scope, (name) =>
				queriedScopes.push(name),
			);
			const notReady = await hasNotReadyScope(
				lookedUpIn.articleScopes,
				resolved ? queriedScopes.slice(0, -1) : queriedScopes,
			);
			const dependency = fragmentDependency(lookedUpIn, scope, id, resolved);
			if (changedSince(context.dependencies().list, [dependency])) markUnavailable();
			context.dependOn(dependency);
			if (unavailable.length || notReady) {
				context.markIncomplete();
				markUnavailable();
			}
			if (!resolved) {
				if (purpose === "material-usages") context.markIncomplete();
				return undefined;
			}

			// A fragment shown only through a link has no parse in memory: without one of its own the article stays uncached.
			let fragmentContent = parseFromScratch
				? await this._parseFragment(resolved, language, true, purpose, markUnavailable, context)
				: await resolved.article.parsedContent.read();
			if (
				!parseFromScratch &&
				(!fragmentContent?.dependencies.complete ||
					!vouchesFor(fragmentContent.dependencies, resolved.article) ||
					resolved.article.isParseStale())
			) {
				fragmentContent = await this._parseFragment(resolved, language, false);
			}
			for (const reason of fragmentErrorReasons(fragmentContent?.tree)) fragmentErrors.add(reason);
			if (fragmentContent) replayDependencies(context, fragmentContent.dependencies);
			if (!fragmentContent || !vouchesFor(fragmentContent.dependencies, resolved.article))
				context.markIncomplete();
			const items = fragmentContent?.tree?.content ?? (purpose === "material-usages" ? [] : undefined);
			return items ? { items, owner: resolved.owner, path: resolved.article.ref.path.value } : undefined;
		};

		const getPropertyValue = (id: string) => {
			const prop = article.props?.properties?.find((x) => x.id === id);
			return prop?.value?.join(", ");
		};

		const resourceIds = new Set<string>();
		const getLinkId = (fileName: Path) => {
			if (!withResources) return undefined;

			const id = getResourceArticleId(wsPath, article.logicPath, fileName.nameWithExtension);
			if (!resourceIds.has(id)) {
				resourceIds.add(id);
				resources.push(fileName);
			}
			return id;
		};

		const readResource = async (src: string) => {
			if (!withResources || !parsedContent) return undefined;
			try {
				const rm = parsedContent.parsedContext.getResourceManager();
				const path = new Path(src);
				const buffer = await rm.getContent(path);
				// ResourceManager answers a failed read as a missing file.
				if (buffer == null && (await rm.exists(path))) context.markIncomplete();
				context.dependOn(fileDependency(await rm.getReadableAbsolutePath(path), buffer ?? null));
				if (buffer == null) return undefined;
				const text = buffer.toString();
				return text || undefined;
			} catch {
				context.markIncomplete();
				return undefined;
			}
		};

		const getDrawioTexts = async (src: string) => {
			if (!withResources || !parsedContent) return [];
			const rm = parsedContent.parsedContext.getResourceManager();
			const path = new Path(src);
			const absolutePath = await rm.getReadableAbsolutePath(path);
			const resource = await drawio.forceFetch(absolutePath.value, {
				context: async () => {
					const buffer = await rm.getContent(path);
					return {
						dependency: fileDependency(absolutePath, buffer ?? null),
						incomplete: buffer == null && (await rm.exists(path)),
						texts: buffer?.length ? await extractTextsSvg(buffer.toString().trim()) : [],
					};
				},
			});
			context.dependOn(resource.dependency);
			if (resource.incomplete) context.markIncomplete();
			return resource.texts;
		};

		const getDbDiagramTexts = async (src: string, tags: string, primary: string): Promise<string[] | undefined> => {
			if (!withResources || !parsedContent) return undefined;
			try {
				const rm = parsedContent.parsedContext.getResourceManager();
				const diagramRef = fp.getItemRef(rm.getAbsolutePath(new Path(src)));
				const diagram = new DbDiagram(context.getTablesManager(), fp, context);
				await diagram.addDiagram(diagramRef, tags, "default", rm.rootPath, primary || undefined);
				return extractTextsSvg(diagram.getSvg());
			} catch {
				context.markIncomplete();
				return undefined;
			}
		};

		const metadata = articleMetadata(wsPath, catalog, article);
		const articleLang = metadata.lang;

		const articleId = getArticleId(wsPath, article.logicPath);

		const localItems =
			purpose === "fulltext" && parsedContent
				? await parseNotingFailures(
						context,
						new SearchArticleContentParser({
							articleId,
							title,
							items: parsedContent.tree.content,
							getFragmentItems,
							getPropertyValue,
							getLinkId,
							readResource,
							getDrawioTexts: drawio ? getDrawioTexts : undefined,
							getDbDiagramTexts,
							getDiagramRendererServerUrl: () =>
								this._options.parserContextFactory.getDiagramRendererServerUrl(),
							lang: articleLang,
						}),
					)
				: undefined;

		const searchArticle: ModulithArticle<SearchArticleArticleMetadata, SearchArticleItemMetadata> = {
			id: articleId,
			title,
			children: [],
			items: localItems,
			metadata,
		};

		let remoteSearchArticle: RemoteSearchArticle | undefined;
		if (purpose === "fulltext" && withRemote && this._options.remoteVersion) {
			const remoteItems = parsedContent
				? await parseNotingFailures(
						context,
						new RemoteSearchArticleContentParser({
							items: parsedContent.tree.content,
							getFragmentItems,
							getPropertyValue,
							readResource,
							remoteVersion: this._options.remoteVersion,
							lang: articleLang,
						}),
					)
				: [];

			remoteSearchArticle = {
				id: getArticleId(wsPath, article.logicPath),
				title,
				children: [],
				items: remoteItems,
				metadata,
			};
		}

		if (parsedContent) {
			const complete = await collectFragmentUsageChains(
				parsedContent.tree.content,
				getFragmentItems,
				(fragments) =>
					rememberChain([
						...templateChain,
						...fragments.map(({ fragment, reference }, index) => ({
							material: {
								kind: "fragment" as const,
								owner: fragment.owner.name,
								path: new Path(fragment.path).removeExtraSymbols.value,
							},
							reference: {
								kind: "fragment" as const,
								id: reference.id,
								scope: getFragmentScope(reference.type),
								lookedUpIn: (index ? fragments[index - 1].fragment.owner : catalog).name,
							},
						})),
					]),
			);
			if (!complete) context.markIncomplete();
		}
		if (purpose === "material-usages" && fragmentErrors.size) context.markIncomplete();

		progressCallback?.(1);

		const dependencies = context.dependencies();
		if (dependencies.conflicted) markUnavailable();
		return {
			searchArticle,
			remoteSearchArticle,
			parsedContent,
			resources,
			dependencies,
			fragmentErrors: [...fragmentErrors],
			materialChains: [...materialChains.values()],
			materialUsagesAvailable,
		};
	}

	private async _parseFragment(
		{ article, owner }: ResolvedArticle,
		language: UiLanguage,
		fromScratch = true,
		purpose: ParsingPurpose = "fulltext",
		onUnavailable?: () => void,
		parentContext?: ParserContext,
	): Promise<Content | undefined> {
		const context = await this._options.parserContextFactory.fromArticle(
			article,
			owner,
			language,
			fromScratch,
			purpose,
		);
		const content = await this._parseArticleContent(article, context, owner, !fromScratch, onUnavailable);
		if (parentContext) {
			const dependencies = context.dependencies();
			if (changedSince(parentContext.dependencies().list, dependencies.list)) onUnavailable?.();
			replayDependencies(parentContext, dependencies);
		}
		return content;
	}

	private async _parseArticleContent(
		article: Article,
		context: ParserContext,
		catalog: ReadonlyCatalog,
		useFragmentCache = false,
		onUnavailable?: () => void,
	): Promise<Content | undefined> {
		try {
			if (useFragmentCache) return await parseFragment(article, context);
			if (article.props.template) {
				const queriedScopes: string[] = [];
				const { resolved, unavailable } = await ArticleProvider.lookup(
					catalog,
					"template",
					article.props.template,
					undefined,
					(name) => queriedScopes.push(name),
				);
				const notReady = await hasNotReadyScope(
					catalog.articleScopes,
					resolved ? queriedScopes.slice(0, -1) : queriedScopes,
				);
				context.dependOn(templateDependency(catalog, article.props.template, resolved));
				if (unavailable.length || notReady || !resolved) context.markIncomplete();
				if (unavailable.length || notReady) onUnavailable?.();
				if (resolved)
					context.dependOn(articleDependency(resolved.article, await resolved.article.getContent()));
			}
			const text = await article.getContent();
			context.dependOn(articleDependency(article, text));
			return await this._options.parser.parse(text, context);
		} catch {
			context.markIncomplete();
			onUnavailable?.();
			return;
		}
	}
}

const addFragmentErrorReason = (reasons: Set<string>, error: unknown) => {
	const reason = (error as { reason?: string } | undefined)?.reason;
	if (reason) reasons.add(reason.startsWith("not-found") ? `missing:${reason}` : reason);
};

export const fragmentErrorReasons = (tree: JSONContent | undefined): string[] => {
	const reasons = new Set<string>();
	const visit = (node: JSONContent | undefined) => {
		if (!node || typeof node !== "object") return;
		if (node.type === "fragment") {
			addFragmentErrorReason(reasons, node.attrs?.error);
			if (Array.isArray(node.attrs?.content)) {
				for (const child of node.attrs.content) visit(child);
			}
		}
		for (const mark of node.marks ?? []) {
			if (mark.type === "fragment-link") addFragmentErrorReason(reasons, mark.attrs?.error);
		}
		for (const child of node.content ?? []) visit(child);
	};
	visit(tree);
	return [...reasons];
};

const parseNotingFailures = async <T>(
	context: ParserContext,
	parser: { parse(): Promise<T>; readonly complete: boolean },
): Promise<T> => {
	const items = await parser.parse();
	if (!parser.complete) context.markIncomplete();
	return items;
};

const articleMetadata = (
	wsPath: WorkspacePath,
	catalog: ReadonlyCatalog,
	article: Article,
): SearchArticleArticleMetadata => ({
	type: "article",
	catalogId: catalog.name,
	refPath: article.ref.path.value,
	logicPath: article.logicPath,
	wsPath,
	lang: getLang(article.logicPath, catalog.props.language, catalog.props.supportedLanguages),
	properties: convertProperties(article.props.properties),
});

const convertProperties = (properties: PropertyValue[] | undefined) => {
	if (!properties) return {};
	return Object.fromEntries(properties.map((x) => [x.id, isEmptyArray(x.value) ? true : (x.value ?? true)]));
};

const isEmptyArray = (value: unknown) => {
	return Array.isArray(value) && value.length === 0;
};
