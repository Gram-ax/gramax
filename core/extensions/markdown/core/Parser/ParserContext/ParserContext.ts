/** biome-ignore-all lint/suspicious/noExplicitAny: it's ok */
import { type Dependencies, type Dependency, DependencySet, propDependency } from "@core/ContentCache/Dependency";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { resolveProp } from "@core/FileStructue/Item/ItemPropsUtils";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import type { TableDB } from "@ext/tableDB/table";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import type FileProvider from "../../../../../logic/FileProvider/model/FileProvider";
import Path from "../../../../../logic/FileProvider/Path/Path";
import type { Article } from "../../../../../logic/FileStructue/Article/Article";
import type { Item } from "../../../../../logic/FileStructue/Item/Item";
import type UiLanguage from "../../../../localization/core/model/Language";
import type UserInfo from "../../../../security/logic/User/UserInfo";
import type MarkdownFormatter from "../../edit/logic/Formatter/Formatter";
import type MarkdownParser from "../Parser";

export type ParsingPurpose = "fulltext" | "material-usages";

export default interface ParserContext {
	getParsingPurpose?(): ParsingPurpose;
	getItemByPath(itemPath: Path): Item;
	getRootLogicPath(): Path;
	/** `null` for a document outside a catalog: the home page text block. */
	getArticle(): Article | null;
	getCatalog(): ReadonlyCatalog | null;
	getStorageId(): string;
	getRootPath(): Path;
	getBasePath(): Path;
	getLanguage(): UiLanguage;
	getDiagramRendererServerUrl(): string;
	getProp(propName: string): any;
	getTablesManager(): TableDB;
	getUserByMail(mail: string): Promise<UserInfo>;
	createContext(article: Article, owner: ReadonlyCatalog): ParserContext;
	/** Paths of the articles that embed this one, outermost first, ending with this article's own path. */
	getEmbeddingChain(): string[];
	/** The context of the outermost article, the page this one is parsed into; this one when it is that page. */
	getEmbeddingRoot(): ParserContext;
	/** Records this article, and every article whose parse embeds it, as taking content from the article scope `name`. */
	dependOnScope(name: string): void;
	/** Records a source of this article's parse, and of every parse that embeds it. */
	dependOn(dependency: Dependency): void;
	/** Records that this article's parse, and every parse that embeds it, rests on something no dependency can tell. */
	markIncomplete(): void;
	/** Records that a source changed mid-parse while reading this article or an embedded fragment. */
	markConflicted?(): void;
	/** What this context and the articles it embedded have recorded so far. */
	dependencies(): Dependencies;
	/** Whether the parse takes nothing from memory: fragments parsed anew, table schemas read again from their files. */
	parsesFromScratch(): boolean;
	getWorkspaceManager(): WorkspaceManager;
	getRepositoryProvider(): RepositoryProvider;
	fp: FileProvider;
	parser: MarkdownParser;
	formatter: MarkdownFormatter;
}

export class ArticleParserContext implements ParserContext {
	private readonly _dependencies = new DependencySet();
	private _fromScratch = false;

	constructor(
		private _article: Article,
		private _catalog: ReadonlyCatalog,
		private _basePath: Path,
		private _language: UiLanguage,
		private _diagramRendererServerUrl: string,
		private _tablesManager: TableDB,
		private _getUserByMail: (mail: string) => Promise<UserInfo> | UserInfo,
		private _wm: WorkspaceManager,
		private _rp: RepositoryProvider,
		readonly fp: FileProvider,
		readonly parser: MarkdownParser,
		readonly formatter: MarkdownFormatter,
		private _embeddedIn: string[] = [],
		private _embedding?: WeakRef<ParserContext>,
		private _purpose: ParsingPurpose = "fulltext",
	) {}

	getParsingPurpose(): ParsingPurpose {
		return this._purpose;
	}

	getDiagramRendererServerUrl(): string {
		return this._diagramRendererServerUrl;
	}

	getItemByPath(itemPath: Path): Item {
		return this._catalog.findItemByItemPath(itemPath);
	}

	getArticle() {
		return this._article;
	}

	getCatalog() {
		return this._catalog;
	}

	getStorageId() {
		return this._article.ref.storageId;
	}

	getRootLogicPath() {
		return new Path(this._catalog?.name);
	}

	getRootPath() {
		return this._catalog?.getRootCategoryPath();
	}

	getBasePath() {
		return this._basePath;
	}

	getLanguage() {
		return this._language;
	}

	getTablesManager(): TableDB {
		return this._tablesManager;
	}

	async getUserByMail(mail: string): Promise<UserInfo> {
		return await this._getUserByMail(mail);
	}

	getWorkspaceManager(): WorkspaceManager {
		return this._wm;
	}

	getRepositoryProvider(): RepositoryProvider {
		return this._rp;
	}

	createContext(article: Article, owner: ReadonlyCatalog) {
		return new ArticleParserContext(
			article,
			owner,
			this._basePath,
			this._language,
			this._diagramRendererServerUrl,
			this._tablesManager,
			this._getUserByMail,
			this._wm,
			this._rp,
			this.fp,
			this.parser,
			this.formatter,
			this.getEmbeddingChain(),
			new WeakRef<ParserContext>(this),
			this._purpose,
		);
	}

	getEmbeddingChain() {
		return [...this._embeddedIn, this._article.ref.path.value];
	}

	getEmbeddingRoot(): ParserContext {
		return this._embedding?.deref()?.getEmbeddingRoot() ?? this;
	}

	dependOnScope(name: string) {
		this._catalog.articleScopes.addDependent(name, this._article);
		this._embedding?.deref()?.dependOnScope(name);
	}

	dependOn(dependency: Dependency) {
		this._dependencies.dependOn(dependency);
		this._embedding?.deref()?.dependOn(dependency);
	}

	markIncomplete() {
		this._dependencies.markIncomplete();
		this._embedding?.deref()?.markIncomplete();
	}

	markConflicted() {
		this._dependencies.markConflicted();
		this._embedding?.deref()?.markConflicted?.();
	}

	dependencies() {
		return this._dependencies.snapshot();
	}

	parsesFromScratch(): boolean {
		const root = this.getEmbeddingRoot();
		return this._purpose === "material-usages" || (root === this ? this._fromScratch : root.parsesFromScratch());
	}

	/** From now on the parse takes nothing from memory, nor do the articles it embeds: a parse to check a cached one. */
	fromScratch(): this {
		this._fromScratch = true;
		this._tablesManager = this._tablesManager.withoutMemory();
		return this;
	}

	getProp(propName: string): any {
		const value = resolveProp(this._article, propName);
		this.dependOn(propDependency(this._article.ref.path, propName, value));
		return value;
	}
}
