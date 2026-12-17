import { GRAMAX_DIRECTORY } from "@app/config/const";
import type Context from "@core/Context/Context";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { Article, type ArticleProps } from "@core/FileStructue/Article/Article";
import { type FrontmatterFailure, frontmatterFailure } from "@core/FileStructue/Article/ArticleError";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import type ResourceUpdaterFactory from "@core/Resource/ResourceUpdaterFactory";
import DateUtils from "@core-ui/utils/dateUtils";
import type { ResolvedArticle, ScopedArticleType } from "@ext/articleProvider/logic/ArticleScopes";
import type { ItemID } from "@ext/articleProvider/models/types";
import isOpenConflict from "@ext/git/core/GitConflict/logic/isOpenConflict";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import type MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import type MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import type { JSONContent } from "@tiptap/core";
import assert from "assert";

const pathKey = (path: Path) => path.removeExtraSymbols.value;

export enum ArticleProviders {}
export type ArticleLookup = { resolved: ResolvedArticle | null; unavailable: string[] };
export type ArticleProviderType = keyof typeof ArticleProviders;

export default class ArticleProvider {
	private _articles = new Map<ItemID, Article<ArticleProps>>();
	private _byPath = new Map<string, Article<ArticleProps>>();
	private _rootPath: Path;
	private _reader: (() => Promise<void>) | null = null;
	private _loaded: Promise<void> | null = null;

	constructor(
		readonly type: ArticleProviderType,
		protected _fp: FileProvider,
		protected _fs: FileStructure,
		protected _catalog: Catalog,
		directory: Path,
	) {
		this._rootPath = new Path([this._catalog.basePath.value, GRAMAX_DIRECTORY, directory.value]);
	}

	/**
	 * The directory is read on the first question, not when the catalog is read: the search pass and the backlinks
	 * build every catalog of the workspace and never ask a provider anything. A catalog read again is a new catalog,
	 * with providers of its own.
	 */
	protected _readWhenAsked(read: () => Promise<void> = () => this.readArticles()) {
		this._reader = read;
	}

	/** Reads the directory once; a failed read is tried again next time. */
	public async load(): Promise<void> {
		if (!this._reader) return;
		this._loaded ??= this._reader().catch((error) => {
			this._loaded = null;
			throw error;
		});
		await this._loaded;
	}

	public static getProvider(catalog: ContextualCatalog, type: ArticleProviderType) {
		const provider = Object.values(catalog.customProviders).find(
			(p): p is ArticleProvider => p instanceof ArticleProvider && p.type === type,
		);
		if (!provider) throw new Error(`Unknown article provider type: ${type}`);
		return provider;
	}

	public static async resolve(
		catalog: ReadonlyCatalog,
		type: ScopedArticleType,
		id: ItemID,
		scope?: string,
		asking?: (scope: string) => void,
	): Promise<ResolvedArticle | null> {
		return (await ArticleProvider.lookup(catalog, type, id, scope, asking)).resolved;
	}

	/**
	 * Like `resolve`, and names the scopes whose reader failed: a failing scope counts as not having the id. `asking`
	 * hears the name of each scope right before it is asked, whatever it answers.
	 */
	public static async lookup(
		catalog: ReadonlyCatalog,
		type: ScopedArticleType,
		id: ItemID,
		scope?: string,
		asking?: (scope: string) => void,
	): Promise<ArticleLookup> {
		const scopes = catalog.articleScopes;
		const unavailable: string[] = [];
		const ask = async (name: string) => {
			asking?.(name);
			try {
				return (await scopes.get(name)?.resolve(type, id)) ?? null;
			} catch (error) {
				unavailable.push(name);
				addEvent("scope-resolve-failed", Level.Commands, { scope: name, type, id, error: String(error) });
				return null;
			}
		};

		if (scope) return { resolved: await ask(scope), unavailable };

		const provider =
			type === "fragment" ? catalog.customProviders.fragmentProvider : catalog.customProviders.templateProvider;
		const own = await provider.getArticle(id);
		if (own) return { resolved: { article: own, owner: catalog }, unavailable };

		for (const name of scopes.names()) {
			const found = await ask(name);
			if (found) return { resolved: found, unavailable };
		}

		return { resolved: null, unavailable };
	}

	public async create(
		id: ItemID,
		tree: JSONContent,
		formatter: MarkdownFormatter,
		parserContextFactory: ParserContextFactory,
		parser: MarkdownParser,
		ctx: Context,
		props: ArticleProps,
	): Promise<Article<ArticleProps>> {
		await this.load();
		const article = this._createArticle(this.getArticlePath(id), props, Date.now(), "\n\n");
		this._setArticle(article);

		await this.updateContent(id, tree, formatter, parserContextFactory, parser, ctx);
		return article;
	}

	public async getContent(id: ItemID) {
		const article = await this.getArticle(id);
		assert(article, `Article with id ${id} not found in provider`);
		return await article.getContent();
	}

	public async getTreeFromContent(
		id: ItemID,
		content: string,
		parser: MarkdownParser,
		parserContextFactory: ParserContextFactory,
		ctx: Context,
	): Promise<JSONContent> {
		const article = await this.getArticle(id);
		assert(article, `Article with id ${id} not found in provider`);

		const context = await parserContextFactory.fromArticle(
			article,
			this._catalog,
			convertContentToUiLanguage(ctx.contentLanguage || this._catalog.props.language),
		);

		return (await parser.parse(content, context))?.tree;
	}

	public async getArticle(id: ItemID): Promise<Article<ArticleProps> | undefined> {
		await this.load();
		return this._articles.get(id);
	}

	/**
	 * The article at a catalog-relative path, which the catalog's own tree never holds: everything a
	 * provider keeps lives in `.gramax`, outside the tree and outside every route.
	 */
	public async findArticleByPath(path: Path): Promise<Article<ArticleProps> | undefined> {
		await this.load();
		return this._byPath.get(pathKey(path));
	}

	public async remove(
		id: ItemID,
		parser: MarkdownParser,
		parserContextFactory: ParserContextFactory,
		ctx: Context,
		keepResources = false,
	) {
		const article = await this.getArticle(id);
		assert(article, `Article with id ${id} not found in provider`);
		this._forget(article);

		if (await article.parsedContent.isNull()) {
			const context = await parserContextFactory.fromArticle(
				article,
				this._catalog,
				convertContentToUiLanguage(ctx.contentLanguage || this._catalog.props.language),
			);

			await article.parsedContent.write(async () => parser.parse(await article.getContent(), context));
		}

		if (!keepResources)
			await article.parsedContent.write(async (p) => {
				await p.parsedContext?.getResourceManager()?.deleteAll();
				return p;
			});

		if (await this._fp.exists(this.getArticlePath(id))) await this._fp.delete(this.getArticlePath(id));
	}

	public async getTree(id: ItemID, parser: MarkdownParser, parserContextFactory: ParserContextFactory, ctx: Context) {
		const article = await this.getArticle(id);
		assert(article, `Article with id ${id} not found`);

		if ((await article.parsedContent.isNull()) || article.isParseStale()) {
			const markCurrent = article.beginParse();
			const context = await parserContextFactory.fromArticle(
				article,
				this._catalog,
				convertContentToUiLanguage(ctx.contentLanguage || this._catalog.props.language),
			);

			await article.parsedContent.write(async () => {
				const parsed = await parser.parse(await article.getContent(), context);
				markCurrent();
				return parsed;
			});
		}

		return article.parsedContent.read((p) => p.tree);
	}

	public async updateProps(
		id: ItemID,
		resourceUpdaterFactory: ResourceUpdaterFactory,
		props?: ArticleProps,
		ctx?: Context,
	) {
		const article = await this.getArticle(id);
		if (!article) return;

		await article.updateProps(
			{ ...props, logicPath: article.logicPath },
			resourceUpdaterFactory.withContext(ctx)(this._catalog),
			this._catalog,
		);
	}

	public async findItemByLogicPath(logicPath: string) {
		await this.load();
		return Array.from(this._articles.values()).find((item) => item.logicPath === logicPath);
	}

	public async updateContent(
		id: ItemID,
		tree: JSONContent,
		formatter: MarkdownFormatter,
		parserContextFactory: ParserContextFactory,
		parser: MarkdownParser,
		ctx: Context,
	) {
		const article = await this.getArticle(id);
		if (!article) return;

		const context = await parserContextFactory.fromArticle(
			article,
			this._catalog,
			convertContentToUiLanguage(ctx.contentLanguage || this._catalog.props.language),
		);

		const content = await formatter.render(tree, context);
		await article.updateContent(content);
		await article.parsedContent.write(() => parser.parse(content, context));
	}

	// Not `getItems`: subclasses reshape that for a list in the interface, `InboxProvider` whatever `simple` says.
	public async getArticleList(): Promise<Article<ArticleProps>[]> {
		await this.load();
		if (!this._articles.size) await this.readArticles();
		return Array.from(this._articles.values());
	}

	public async getItems<T = unknown>(simple?: boolean): Promise<T[]> {
		await this.load();
		if (!this._articles.size) await this.readArticles();
		if (simple) return Array.from(this._articles.values()).map((item) => item as T);

		const notes: T[] = [];
		const values = Array.from(this._articles.values()).sort((a, b) =>
			DateUtils.sort(b.lastModified, a.lastModified),
		);

		const conflicted = await this._conflictedPaths();
		for (const item of values) {
			const created = await this._createItem<T>(item);
			const path = this._catalog.getRepositoryRelativePath(item.ref).value;
			notes.push(conflicted.has(path) ? { ...created, path, hasConflict: true } : { ...created, path });
		}

		return notes;
	}

	protected async _conflictedPaths(): Promise<Set<string>> {
		const manifest = this._catalog.repo?.conflictManifest;
		if (!manifest) return new Set();

		const { files } = await manifest.read();
		return new Set(
			Object.values(files)
				.filter((record) => isOpenConflict(record))
				.map((record) => record.path),
		);
	}

	public async readArticles(path?: Path) {
		const rootPath: Path = path ?? this._rootPath;
		this._forgetArticlesUnder(rootPath, await this._readArticlesUnder(rootPath));
	}

	private async _readArticlesUnder(rootPath: Path): Promise<Set<string>> {
		const read = new Set<string>();
		if (!(await this._fp.exists(rootPath))) return read;

		for (const item of await this._fp.getItems(rootPath)) {
			const newPath = rootPath.join(new Path(item.name));

			if (item.isDirectory()) {
				for (const id of await this._readArticlesUnder(newPath)) read.add(id);
			} else {
				if (!item.name.endsWith(".md")) continue;

				const { props, content, error, errorLine } = this._fs.parseMarkdown(await this._fp.read(newPath));
				const lastModified = item.mtimeMs;
				const article = this._createArticle(
					newPath,
					props,
					lastModified,
					content,
					frontmatterFailure(error?.message, errorLine),
				);
				this._setArticle(article);
				read.add(pathKey(article.ref.path));
			}
		}

		return read;
	}

	/**
	 * Not every deletion comes through `remove`: a sync, a branch switch or a reset takes the file
	 * away, and whoever asks next is answered about an article that is no longer there.
	 */
	private _forgetArticlesUnder(rootPath: Path, read: Set<string>) {
		for (const [key, article] of this._byPath) {
			if (read.has(key) || !article.ref.path.startsWith(rootPath)) continue;
			this._forget(article);
		}
	}

	private _forget(article: Article<ArticleProps>) {
		const id = article.ref.path.name;
		this._byPath.delete(pathKey(article.ref.path));
		// Two roots can hold the same id -- the fragments provider still reads the old OPFS path -- and
		// the one the id points at is whichever was read last.
		if (this._articles.get(id) === article) this._articles.delete(id);
	}

	public getArticlePath(id: ItemID): Path {
		return this._rootPath.join(new Path(`${id}.md`));
	}

	private _setArticle(article: Article<ArticleProps>) {
		this._articles.set(article.ref.path.name, article);
		this._byPath.set(pathKey(article.ref.path), article);
	}

	private _createArticle(
		path: Path,
		props: ArticleProps,
		lastModified: number = Date.now(),
		content?: string,
		error?: FrontmatterFailure,
	) {
		return new Article({
			ref: this._fs.fp.getItemRef(path),
			parent: null,
			props,
			content: content ?? "",
			logicPath: path.stripExtension,
			fs: this._fs,
			lastModified,
			error,
		});
	}

	protected _createItem<T>(item: Article<ArticleProps>): T | Promise<T> {
		return {
			id: item.ref.path.name,
			title: item.props.title ?? "",
		} as T;
	}
}
