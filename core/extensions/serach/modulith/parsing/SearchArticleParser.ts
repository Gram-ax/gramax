import {
	articleDependency,
	catalogSettingsDependency,
	changedSince,
	type Dependencies,
	type Dependency,
	fileDependency,
	fragmentDependency,
	replayDependencies,
	stableJson,
	vouchesFor,
} from "@core/ContentCache/Dependency";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { resolveResourceReadSource } from "@core/FileProvider/ResourceReadSource";
import type { Article, ArticleProps, Content } from "@core/FileStructue/Article/Article";
import { leadingHeader } from "@core/FileStructue/Article/leadingHeader";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { XxHash } from "@core/Hash/Hasher";
import type ResourceManager from "@core/Resource/ResourceManager";
import DbDiagram from "@core-ui/DbDiagram";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import type { ResolvedArticle } from "@ext/articleProvider/logic/ArticleScopes";
import type UiLanguage from "@ext/localization/core/model/Language";
import { resolveLanguage } from "@ext/localization/core/model/Language";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import { createPrivateParserContext } from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import type { FragmentReference } from "@ext/markdown/elements/fragment/edit/model/types";
import { getFragmentLegacyPath } from "@ext/markdown/elements/fragment/logic/getFragmentLegacyPath";
import getFragmentScope from "@ext/markdown/elements/fragment/logic/getFragmentScope";
import type { PropertyValue } from "@ext/properties/models";
import { type CachedSearchArticle, itemsOf, type ParseCache, toCached } from "@ext/serach/modulith/cache/SearchCaches";
import { extractTextsSvg } from "@ext/serach/modulith/parsing/extractTextsSvg";
import { getArticleId, getResourceArticleId } from "@ext/serach/modulith/parsing/getArticleId";
import type { PdfIndexPass } from "@ext/serach/modulith/parsing/PdfIndexPass";
import { pullLfsObjectForParse } from "@ext/serach/modulith/parsing/pullLfsObjectForParse";
import RemoteSearchArticleContentParser from "@ext/serach/modulith/parsing/RemoteSearchArticleContentParser";
import SearchArticleContentParser from "@ext/serach/modulith/parsing/SearchArticleContentParser";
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
import type { TableDB } from "@ext/tableDB/table";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import { ArticleItemCollector, type Article as ModulithArticle } from "@ics/article-search/article";
import { AggregateProgress, type MultiLock, type ProgressCallback, SemaphoreLock } from "@ics/article-search-utils";
import { getPluginParseSignature } from "@plugins/store";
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
// PDF and DOCX keep the bare content hash that indexes built before versioning already store.
const PARSER_VERSION: Record<ResourceParseFormat, number> = { pdf: 0, docx: 0, spreadsheet: 1, presentation: 1 };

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
	private _resourceParsingPause: Promise<void> | undefined;
	private _resourceParsesInFlight = 0;
	private _onResourceParsesDone: (() => void) | undefined;

	constructor(private readonly _options: SearchArticleParserOptions) {}

	/**
	 * Runs `task` once the attachments being parsed are done, and starts no new one until it ends. A save of a large
	 * index takes 1-2 GB on top of the index for a few seconds, a parse of a large file hundreds of MB; at the same
	 * time they add up.
	 */
	async withResourceParsingPaused<T>(task: () => Promise<T>): Promise<T> {
		let resume = () => {};
		const pause = new Promise<void>((resolve) => (resume = resolve));
		this._resourceParsingPause = pause;
		try {
			if (this._resourceParsesInFlight > 0)
				await new Promise<void>((resolve) => (this._onResourceParsesDone = resolve));
			return await task();
		} finally {
			if (this._resourceParsingPause === pause) this._resourceParsingPause = undefined;
			resume();
		}
	}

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
	}> {
		const searchArticlesByPath: Map<string, SearchArticle> = new Map();
		const remoteSearchArticlesByPath: Map<string, RemoteSearchArticle> | undefined = withRemote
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
			const { searchArticle, remoteSearchArticle, resources, resourceManager } = await this._articleForSearch(
				wsPath,
				fp,
				catalog,
				article,
				withResources && this._options.resourceParseClient != null,
				withRemote,
				aggProgress.getProgressCallback(i),
				cache,
				drawio,
			);

			searchArticlesByPath.set(article.logicPath, searchArticle);
			if (remoteSearchArticle) {
				remoteSearchArticlesByPath?.set(article.logicPath, remoteSearchArticle);
			}

			if (withResources) {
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
		const remoteSearchArticles: RemoteSearchArticle[] | undefined = withRemote ? [] : undefined;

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

		return { searchArticles, resourcesInfo, remoteSearchArticles };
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
									return this._whileResourceParsingAllowed(() =>
										client.parseResourceFile!(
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
										),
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
			language,
			getPluginParseSignature(),
			(await this._options.parserContextFactory.getDiagramRendererServerUrl()) ?? "",
			withResources && this._options.resourceParseClient != null,
			(withRemote && this._options.remoteVersion?.version) || "",
		].join("\n");
	}

	async terminate(): Promise<void> {
		await this._options.resourceParseClient?.terminate();
	}

	private async _whileResourceParsingAllowed<T>(parse: () => Promise<T>): Promise<T> {
		while (this._resourceParsingPause) await this._resourceParsingPause;
		this._resourceParsesInFlight++;
		try {
			return await parse();
		} finally {
			if (--this._resourceParsesInFlight === 0) {
				this._onResourceParsesDone?.();
				this._onResourceParsesDone = undefined;
			}
		}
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
			return await this._whileResourceParsingAllowed(async () => {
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
			});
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
		const cached = cache && !cache.fromScratch && (await cache.entries.take(id, cache.check));
		if (cached && !cache.verifies()) {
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
			Boolean(cached) || Boolean(cache?.fromScratch),
			drawio,
		);
		const { searchArticle, remoteSearchArticle, resources, parsedContent, dependencies } = created;
		const parsed = toCached(searchArticle.title, searchArticle.items, remoteSearchArticle?.items, resources);
		if (cached) {
			// A check that could not read everything, a diagram server that did not answer, proves nothing.
			if (!dependencies.complete) return this._fromCache(wsPath, catalog, article, cached, withRemote, language);
			if (stableJson(parsed) !== stableJson(cached)) {
				// A source that changed after the pass checked the entry, a pull mid-pass, is no lie of the cache.
				if (!changedSince(cache.entries.dependenciesOf(id) ?? [], dependencies.list)) cache.stale.push(id);
				cache.entries.put(id, parsed, dependencies);
			}
		} else cache?.entries.put(id, parsed, dependencies);
		const parsedResources = parsedContent?.parsedContext.getResourceManager();
		return {
			searchArticle,
			remoteSearchArticle,
			resources,
			resourceManager: async () => parsedResources ?? (await this._resourceManagerOf(catalog, article, language)),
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
			searchArticle: { id, title: cached.title, children: [], items: itemsOf(cached), metadata },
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
		drawio?: DrawioResources,
	): Promise<{
		searchArticle: ModulithArticle<SearchArticleArticleMetadata, SearchArticleItemMetadata>;
		remoteSearchArticle?: RemoteSearchArticle;
		parsedContent: Content;
		resources: Path[];
		dependencies: Dependencies;
	}> {
		// From scratch, nothing comes from memory: fragments are parsed again, table schemas read again.
		const context = await this._options.parserContextFactory.fromArticle(article, catalog, language, fromScratch);
		const parsedContent = await this._parseArticleContent(article, context);
		context.dependOn(catalogSettingsDependency(catalog));
		const title = parsedContent ? (leadingHeader(parsedContent) ?? article.getTitle()) : article.getTitle();

		const resources: Path[] = [];

		const getFragmentItems = async ({ id, type }: FragmentReference, within?: ReadonlyCatalog) => {
			const lookedUpIn = within ?? catalog;
			const scope = getFragmentScope(type);
			const resolved = await ArticleProvider.resolve(lookedUpIn, "fragment", id, scope);
			context.dependOn(fragmentDependency(lookedUpIn, scope, id, resolved));
			if (!resolved) return undefined;

			const fragmentContent = fromScratch
				? await this._parseFragment(resolved, language)
				: await resolved.article.parsedContent.read();
			if (fragmentContent) replayDependencies(context, fragmentContent.dependencies);
			if (!fragmentContent || !vouchesFor(fragmentContent.dependencies, resolved.article))
				context.markIncomplete();
			const items = fragmentContent?.editTree?.content;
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

		const localItems = parsedContent
			? await parseNotingFailures(
					context,
					new SearchArticleContentParser({
						articleId,
						title,
						items: parsedContent.editTree.content,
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
		if (withRemote && this._options.remoteVersion) {
			const remoteItems = parsedContent
				? await parseNotingFailures(
						context,
						new RemoteSearchArticleContentParser({
							items: parsedContent.editTree.content,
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

		progressCallback?.(1);

		return { searchArticle, remoteSearchArticle, parsedContent, resources, dependencies: context.dependencies() };
	}

	/** A fragment parsed anew, as a reader opening it would parse it. */
	private async _parseFragment(
		{ article, owner }: ResolvedArticle,
		language: UiLanguage,
	): Promise<Content | undefined> {
		const context = await this._options.parserContextFactory.fromArticle(article, owner, language, true);
		return await this._parseArticleContent(article, context);
	}

	/** Not the parse a reader left in the article: there is no telling which text that one was made from. */
	private async _parseArticleContent(article: Article, context: ParserContext): Promise<Content | undefined> {
		try {
			const text = await article.getContent();
			context.dependOn(articleDependency(article, text));
			return await this._options.parser.parse(text, context);
		} catch {
			context.markIncomplete();
			return;
		}
	}
}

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
