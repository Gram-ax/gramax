import { type Dependency, DependencySet } from "@core/ContentCache/Dependency";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { Item } from "@core/FileStructue/Item/Item";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import type UiLanguage from "@ext/localization/core/model/Language";
import type UserInfo from "@ext/security/logic/User/UserInfo";
import type { TableDB } from "@ext/tableDB/table";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import type MarkdownFormatter from "../../edit/logic/Formatter/Formatter";
import type MarkdownParser from "../Parser";
import type ParserContext from "./ParserContext";

/** A home page text block: markdown in the workspace assets, with no article or catalog around it. */
export class HomeWidgetParserContext implements ParserContext {
	private readonly _dependencies = new DependencySet();

	constructor(
		private _documentPath: Path,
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
	) {}

	getItemByPath(): Item {
		return null;
	}

	getArticle(): Article | null {
		return null;
	}

	getCatalog(): ReadonlyCatalog | null {
		return null;
	}

	getStorageId(): string {
		return "";
	}

	getRootLogicPath(): Path {
		return Path.empty;
	}

	getRootPath(): Path {
		return null;
	}

	getBasePath(): Path {
		return this._basePath;
	}

	getLanguage(): UiLanguage {
		return this._language;
	}

	getDiagramRendererServerUrl(): string {
		return this._diagramRendererServerUrl;
	}

	getProp(): undefined {
		return undefined;
	}

	getTablesManager(): TableDB {
		return this._tablesManager;
	}

	async getUserByMail(mail: string): Promise<UserInfo> {
		return await this._getUserByMail(mail);
	}

	createContext(): ParserContext {
		throw new Error("A home page text block embeds no articles");
	}

	getEmbeddingChain(): string[] {
		return [this._documentPath.value];
	}

	getEmbeddingRoot(): ParserContext {
		return this;
	}

	dependOnScope(): void {}

	dependOn(dependency: Dependency): void {
		this._dependencies.dependOn(dependency);
	}

	markIncomplete(): void {
		this._dependencies.markIncomplete();
	}

	dependencies() {
		return this._dependencies.snapshot();
	}

	parsesFromScratch(): boolean {
		return false;
	}

	getWorkspaceManager(): WorkspaceManager {
		return this._wm;
	}

	getRepositoryProvider(): RepositoryProvider {
		return this._rp;
	}
}
