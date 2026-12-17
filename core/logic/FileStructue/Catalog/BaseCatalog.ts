import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { CatalogBehavior } from "@core/FileStructue/Catalog/CatalogBehavior";
import type CatalogEntry from "@core/FileStructue/Catalog/CatalogEntry";
import { type CatalogProps, ExcludedProps } from "@core/FileStructue/Catalog/CatalogProps";
import type { ReadonlyBaseCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import type { Item, ItemProps } from "@core/FileStructue/Item/Item";
import type { ItemRef } from "@core/FileStructue/Item/ItemRef";
import type { MakeResourceUpdater } from "@core/Resource/ResourceUpdaterFactory";
import type PathnameData from "@core/RouterPath/model/PathnameData";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import type CatalogEditProps from "@ext/catalog/actions/propsEditor/model/CatalogEditProps";
import type GitStorage from "@ext/git/core/GitStorage/GitStorage";
import type Repository from "@ext/git/core/Repository/Repository";
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import type { ToSpan } from "@ext/loggers/opentelemetry";
import { logError } from "@ext/loggers/opentelemetry";
import { SystemProperties } from "@ext/properties/models";
import type Permission from "@ext/security/logic/Permission/Permission";

export type CatalogOnLoad<C extends BaseCatalog> = (catalog: C) => Promise<void> | void;

export type BaseCatalogInitProps = {
	fs: FileStructure;
	name: string;
	basePath: Path;
	isReadOnly: boolean;
	rootCaterogyRef: ItemRef;
	behavior?: CatalogBehavior;
};

export type CatalogType = "catalog" | "entry";

export default abstract class BaseCatalog<P extends CatalogProps = CatalogProps, I extends ItemProps = ItemProps>
	implements ReadonlyBaseCatalog<P, I>, ToSpan
{
	protected abstract readonly _type: CatalogType;

	private _name: string;
	private _basePath: Path;
	private _isReadOnly: boolean;
	private _rootCategoryRef: ItemRef;
	private _repo: Repository;
	private _pathnameEvents: FileStructure["events"];
	private _behavior: CatalogBehavior;
	private _basePathListeners = new Set<() => void>();

	constructor(init: BaseCatalogInitProps) {
		this._pathnameEvents = init.fs.events;
		this._name = init.name;
		this._basePath = init.basePath;
		this._isReadOnly = init.isReadOnly;
		this._rootCategoryRef = init.rootCaterogyRef;
		this._behavior = init.behavior ?? {};
	}

	static parseName(name: string) {
		let [n, metadata] = name?.split(":") ?? [name];
		if (!metadata) {
			[n, metadata] = name?.split("~") ?? [name];
		}
		return { name: n, metadata };
	}

	get deref() {
		return this;
	}

	get name() {
		return this._name;
	}

	protected set name(name: string) {
		this._name = name;
	}

	get basePath() {
		return this._basePath;
	}

	protected set basePath(basePath: Path) {
		const moved = this._basePath?.value !== basePath.value;
		this._basePath = basePath;
		if (moved) this._basePathListeners.forEach((listener) => listener());
	}

	onBasePathChange(listener: () => void): () => void {
		this._basePathListeners.add(listener);
		return () => this._basePathListeners.delete(listener);
	}

	get isReadOnly() {
		return this._isReadOnly;
	}

	get behavior(): CatalogBehavior {
		return this._behavior;
	}

	protected set repo(repo: Repository) {
		this._repo = repo;
	}

	get repo(): Repository {
		return this._repo ?? RepositoryProvider.null();
	}

	getRootCategoryPath(): Path {
		return this._rootCategoryRef.path.parentDirectoryPath;
	}

	getRootCategoryRef(): ItemRef {
		return this._rootCategoryRef;
	}

	toCatalogRelativePath(workspaceRel: Path): Path | null {
		const base = this.basePath.removeExtraSymbols.value;
		const path = workspaceRel.removeExtraSymbols.value;
		if (!base) return new Path(path);
		if (path === base) return Path.empty;
		if (!path.startsWith(`${base}/`)) return null;
		return new Path(path.slice(base.length + 1));
	}

	getRelativeRootCategoryPath(): Path {
		const root = this._rootCategoryRef.path.parentDirectoryPath;
		return this.basePath.subDirectory(root) ?? Path.empty;
	}

	async getPathname(item?: Pick<Item<I>, "logicPath">): Promise<string> {
		if (this._isReadOnly) return RouterPathProvider.getReadOnlyPathname(item ? item.logicPath : this._name);

		const pathnameData = await this.getPathnameData(item);
		const mutable = { pathname: RouterPathProvider.getPathname(pathnameData).value };
		await this._pathnameEvents.emit("catalog-pathname-resolve", { pathnameData, mutable });
		return mutable.pathname;
	}

	async getPathnameData(item?: Pick<Item<I>, "logicPath">): Promise<PathnameData> {
		const itemLogicPath = item
			? RouterPathProvider.parseItemLogicPath(new Path(item.logicPath)).fullPath
			: undefined;

		if (!this.repo.storage) return { catalogName: this.name, itemLogicPath };

		const group = await (this.repo.storage as GitStorage).getGroup();

		let branch: string;
		try {
			branch = await this.repo.gvc?.getCurrentBranchName();
		} catch (e) {
			logError("catalog-current-branch-failed", e);
		}

		const pathnameData: PathnameData = {
			sourceName: await this.repo.storage.getSourceName(),
			group,
			repo: await this.repo.storage.getName(),
			refname: branch,
			catalogName: this.name,
			itemLogicPath,
		};
		return pathnameData;
	}

	async updateProps(props: CatalogEditProps | CatalogProps, _makeResourceUpdater: MakeResourceUpdater) {
		const newProps = {
			...props,
			properties: props?.properties?.filter((property) => !SystemProperties[property.name.toLowerCase()]),
		};
		Object.keys(newProps)
			.filter((k: keyof typeof newProps) => !ExcludedProps.includes(k))
			.forEach((k) => {
				this.props[k] = newProps[k];
			});
	}

	upgrade<T extends CatalogType, L extends boolean = false>(to: T, load?: L) {
		type R = (T extends "entry" ? CatalogEntry<P> : Catalog<P>) | null;

		if (to === "entry" && this._type === "entry") return this as unknown as R;
		if (to === "catalog" && this._type === "catalog") return this as unknown as R;
		if (load && to === "catalog" && this._type === "entry" && !this.props.isCloning)
			return (this as unknown as CatalogEntry<P>).load() as L extends true ? Promise<R> : never;

		return null;
	}

	abstract get perms(): Permission;

	abstract get props(): P;

	abstract setRepository(repo: Repository): void;
	abstract getRootCategoryDirectoryPath(): Path;

	toSpan() {
		return {
			name: this.name,
			type: this._type,
			isReadOnly: this._isReadOnly,
			basePath: this._basePath.value,
			repo: this._repo,
		};
	}
}
