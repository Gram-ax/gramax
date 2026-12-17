/** biome-ignore-all lint/suspicious/noExplicitAny: it's ok */
import { type Dependency, DependencySet } from "@core/ContentCache/Dependency";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { ItemRef } from "@core/FileStructue/Item/ItemRef";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import type { TableDB } from "@ext/tableDB/table";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import type FileProvider from "../../../../../logic/FileProvider/model/FileProvider";
import Path from "../../../../../logic/FileProvider/Path/Path";
import type { Article } from "../../../../../logic/FileStructue/Article/Article";
import UiLanguage from "../../../../localization/core/model/Language";
import type UserInfo from "../../../../security/logic/User/UserInfo";
import type MarkdownFormatter from "../../edit/logic/Formatter/Formatter";
import type MarkdownParser from "../Parser";
import type ParserContext from "./ParserContext";

export default class TestContext implements ParserContext {
	private readonly _dependencies = new DependencySet();

	constructor(
		private _itemRef: ItemRef,
		private _catalog: ReadonlyCatalog,
		readonly fp: FileProvider,
		readonly parser: MarkdownParser,
		readonly formatter: MarkdownFormatter,
		private _props: Record<string, any> = {},
		private _embeddedIn: string[] = [],
		private _embedding?: WeakRef<ParserContext>,
	) {}

	getDiagramRendererServerUrl(): string {
		return process.env.DIAGRAM_RENDERER_SERVICE_URL;
	}

	getWorkspaceManager(): WorkspaceManager {
		return null;
	}

	getItemByPath(): Article {
		return this._catalog.findArticleByItemRef(this._itemRef);
	}

	getArticle(): Article {
		return this._catalog.findArticleByItemRef(this._itemRef);
	}

	getCatalog() {
		return this._catalog;
	}

	getStorageId(): string {
		return "/testStorageId";
	}

	getRootPath(): Path {
		return new Path("/testRootPath");
	}

	getRootLogicPath(): Path {
		return new Path("/testRootLogicPath");
	}

	getBasePath(): Path {
		return new Path("/testBasePath");
	}

	getLanguage(): UiLanguage {
		return UiLanguage.ru;
	}

	getTablesManager(): TableDB {
		return null;
	}

	getProp(propName: string): any {
		return this._props[propName] ?? {};
	}

	getRepositoryProvider(): RepositoryProvider {
		return null;
	}

	getUserByMail(): Promise<UserInfo> {
		return Promise.resolve({
			name: "Test UserName",
			mail: "testusermail@example.com",
			id: "testId",
		});
	}

	createContext(article: Article, owner: ReadonlyCatalog) {
		return new TestContext(
			article.ref,
			owner,
			this.fp,
			this.parser,
			this.formatter,
			this._props,
			this.getEmbeddingChain(),
			new WeakRef<ParserContext>(this),
		);
	}

	getEmbeddingChain() {
		return [...this._embeddedIn, this._itemRef.path.value];
	}

	getEmbeddingRoot(): ParserContext {
		return this._embedding?.deref()?.getEmbeddingRoot() ?? this;
	}

	dependOnScope(name: string) {
		const article = this.getArticle();
		if (article) this._catalog.articleScopes.addDependent(name, article);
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

	dependencies() {
		return this._dependencies.snapshot();
	}

	parsesFromScratch() {
		return false;
	}
}
