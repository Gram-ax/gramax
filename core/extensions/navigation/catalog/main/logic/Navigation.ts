/** biome-ignore-all lint/complexity/useLiteralKeys: it's ok */

import type ApplicationCache from "@app/cache/ApplicationCache";
import { ApplicationCacheZone } from "@app/cache/ApplicationCache";
import { createEventEmitter, type Event, type HasEvents } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import type CatalogEntry from "@core/FileStructue/Catalog/CatalogEntry";
import isCatalogListed from "@core/FileStructue/Catalog/isCatalogListed";
import type { ReadonlyBaseCatalog, ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type LastVisited from "@core/SitePresenter/LastVisited";
import type { ClientItemRef } from "@core/SitePresenter/SitePresenter";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import t from "@ext/localization/locale/translate";
import { usesCatalogTemplate } from "@ext/templates/logic/templatesOnMove";
import type { Category } from "../../../../../logic/FileStructue/Category/Category";
import type { Item } from "../../../../../logic/FileStructue/Item/Item";
import type {
	ArticleLink,
	CatalogLink,
	CatalogLinkStatus,
	CategoryLink,
	ItemLink,
	ItemLinkOptions,
	TitledLink,
} from "../../../NavigationLinks";

export type NavigationEvents = Event<
	"before-build-nav-tree",
	{ catalog: ReadonlyCatalog; mutableRoot: { root: Category } }
> &
	Event<
		"built-nav-tree",
		{
			catalog: ReadonlyCatalog;
			mutableTree: { tree: ItemLink[] };
			currentItemPath: string;
			metadata: NavTreeMetadata;
		}
	> &
	Event<"filter-item", { catalog: ReadonlyCatalog; item: Item; link: ItemLink }> &
	Event<"filter-catalog", { entry: ReadonlyBaseCatalog; link: CatalogLink }> &
	Event<"filter-related-links", { catalog: ReadonlyBaseCatalog; mutableLinks: { links: TitledLink[] } }> &
	Event<"resolve-root-category", { catalog: ReadonlyCatalog; mutableRef: { ref: ClientItemRef } }>;

export type NavTreeMetadata = { [path: string]: WeakRef<Item> };

interface NavigationCacheOptions {
	cache: ApplicationCache;
	contextKey: string;
	workspacePath: string;
}

interface CachedNavigation {
	tree: ItemLink[];
	metadata: NavTreeMetadata;
}

const getCatalogLinkStatus = ({ repo, props }: ReadonlyBaseCatalog): CatalogLinkStatus => {
	if (props.isCloning) return "cloning";
	if (repo instanceof BrokenRepository && repo.error.message?.includes(`"cmd": "clone"`)) return "clone-failed";
	// A catalog created in the app has no git until it is published, and a folder without git opens as broken.
	if (!repo.storage) return "unpublished";
	return repo instanceof BrokenRepository ? "broken" : "ready";
};

export default class Navigation implements HasEvents<NavigationEvents> {
	private _events = createEventEmitter<NavigationEvents>();

	constructor(private readonly _cacheOptions?: NavigationCacheOptions) {}

	get events() {
		return this._events;
	}

	async getCatalogsLink(
		catalogs: BaseCatalog[],
		lastVisited?: LastVisited,
		filter: (catalog: CatalogEntry) => boolean = () => true,
	): Promise<CatalogLink[]> {
		const catalogLinks = await Promise.all(
			catalogs
				.filter(isCatalogListed)
				.filter(filter)
				.map(async (catalog) => await this.getCatalogLink(catalog, lastVisited)),
		);
		return catalogLinks.filter((c) => c);
	}

	async getRelatedLinks(catalog: ReadonlyBaseCatalog): Promise<TitledLink[]> {
		const relatedLinks = catalog.props.relatedLinks || [];
		const args = { catalog, mutableLinks: { links: relatedLinks } };
		await this._events.emit("filter-related-links", args);
		return args.mutableLinks.links;
	}

	async getCatalogLink(catalog: ReadonlyBaseCatalog, lastVisited?: LastVisited): Promise<CatalogLink> {
		if (!catalog) return null;

		const link: CatalogLink = {
			name: catalog.name,
			pathname: await catalog.getPathname(),
			lastVisited: lastVisited?.getLastVisitedArticle(catalog) ?? null,
			logo: catalog.props[navProps.logo] ?? null,
			logoDark: catalog.props.logo_dark ?? null,
			title: catalog.props[navProps.title] ?? t("article.no-name"),
			query: {},
			group: catalog.props[navProps.group] ?? null,
			style: catalog.props[navProps.style] ?? null,
			description: catalog.props[navProps.description] ?? null,
			order: catalog.props[navProps.order] ?? 999999,
			status: getCatalogLinkStatus(catalog),
			cloneCancelDisabled: catalog.props?.cloneCancelDisabled ?? false,
			redirectOnClone: catalog.props?.redirectOnClone ?? null,
			cloneArgs: catalog.props?.cloneArgs ?? null,
		};

		const filter = await this.events.emit("filter-catalog", { entry: catalog, link });
		return filter ? link : null;
	}

	async getCatalogNav(catalog: ReadonlyCatalog, currentItemPath: string): Promise<ItemLink[]> {
		const parts = currentItemPath?.split("/");
		const currentPaths = new Set(parts?.map((_, index) => parts.slice(0, index + 1).join("/")) ?? []);
		const cacheOptions = this._cacheOptions;
		const cached = cacheOptions
			? await cacheOptions.cache.getOrCreate(
					ApplicationCacheZone.Navigation,
					{ workspacePath: cacheOptions.workspacePath, catalogName: catalog.name },
					cacheOptions.contextKey,
					() => this._buildCatalogNav(catalog),
					// A request can still render an older version after sync has invalidated its cache.
					catalog.props?.resolvedVersion ? catalog.deref : undefined,
				)
			: await this._buildCatalogNav(catalog);
		const items = cached.tree.map((item) => this._applyCurrentItem(item, currentItemPath, currentPaths));
		const mutableTree = { tree: items };
		await this.events.emit("built-nav-tree", {
			catalog,
			currentItemPath,
			mutableTree,
			metadata: { ...cached.metadata },
		});
		return mutableTree.tree;
	}

	private async _buildCatalogNav(catalog: ReadonlyCatalog): Promise<CachedNavigation> {
		const mutableRoot = { root: catalog.getRootCategory() };
		await this.events.emit("before-build-nav-tree", { catalog, mutableRoot });

		const metadata: NavTreeMetadata = {};

		const tree = await this._transformCatalogItemsToLinks(catalog, mutableRoot.root, (item: Item) =>
			this._convertToItemLink(catalog, item, metadata),
		);
		return { tree, metadata };
	}

	async getRootItemLink(catalog: ReadonlyCatalog): Promise<ClientItemRef> {
		const mutableRef = { ref: null };
		await this.events.emit("resolve-root-category", { catalog, mutableRef });
		return mutableRef.ref;
	}

	private async _transformCatalogItemsToLinks(
		catalog: ReadonlyCatalog,
		root: Category,
		transformer: (item: Item) => Promise<ItemLink> | ItemLink,
	): Promise<ItemLink[]> {
		const items = catalog.getCategoryItems(root);
		const result: ItemLink[] = [];
		for (const item of items) {
			const transformed = await transformer(item);
			if (transformed) result.push(transformed);
		}
		return result;
	}

	private async _convertToItemLink(
		catalog: ReadonlyCatalog,
		item: Item,
		metadata: NavTreeMetadata,
	): Promise<ItemLink> {
		const link: ItemLink = {
			ref: { path: item.ref.path.value, storageId: item.ref.storageId },
			icon: item.props[navProps.icon] ?? null,
			title: item.getTitle() ?? item.ref.path.name,
			fileName: item.getFileName(),
			type: null,
			pathname: await catalog.getPathname(item),
			external: item.props.external ?? null,
			query: {},
			isCurrentLink: false,
		};
		const options = await this._getItemLinkOptions(catalog, item as Article);
		if (options) link.options = options;

		if (item.type === ItemType.category) {
			link.type = ItemType.category;
			const categoryLink = link as CategoryLink;
			categoryLink.items = [];
			categoryLink.existContent = true;
			const isFirstLevel = catalog.getRootCategoryPath().compare(item.parent.folderPath);
			categoryLink.isExpanded = isFirstLevel && item.props.expanded !== false;

			for (const i of catalog.getCategoryItems(<Category>item)) {
				const link = await this._convertToItemLink(catalog, i, metadata);
				if (link) categoryLink.items.push(link);
			}

			categoryLink.filter = item.props["filter"] ?? null;
		}

		if (item.type === ItemType.article) {
			link.type = ItemType.article;
			(<ArticleLink>link).alwaysShow = item.props["alwaysShow"] ?? null;
		}

		if (await this._events.emit("filter-item", { catalog, item, link })) {
			metadata[link.pathname] = new WeakRef(item);
			return link;
		}
		return null;
	}

	private _applyCurrentItem(link: ItemLink, currentItemPath: string, currentPaths: ReadonlySet<string>): ItemLink {
		const cloned: ItemLink = {
			...link,
			ref: { ...link.ref },
			isCurrentLink: link.ref.path === currentItemPath,
		};
		if (link.query) cloned.query = { ...link.query };
		if (link.options) cloned.options = { ...link.options };
		if (link.type !== ItemType.category) return cloned;

		const category = cloned as CategoryLink;
		const source = link as CategoryLink;
		category.items = source.items.map((item) => this._applyCurrentItem(item, currentItemPath, currentPaths));
		category.isExpanded =
			source.isExpanded || currentPaths.has(new Path(source.ref.path).parentDirectoryPath.value);
		if (source.filter) category.filter = { ...source.filter };
		return category;
	}

	private async _getItemLinkOptions(catalog: ReadonlyCatalog, item: Article): Promise<ItemLinkOptions> {
		const catalogTemplate = await usesCatalogTemplate(catalog, item);
		const isHasErrorCode = Boolean(item.error);
		if (!catalogTemplate && !isHasErrorCode) return;

		return {
			...(catalogTemplate && { usesCatalogTemplate: true }),
			...(isHasErrorCode && { isHasErrorCode: true }),
		};
	}
}

export enum navProps {
	brand = "brand",
	icon = "icon",
	code = "code",
	logo = "logo",
	order = "order",
	title = "title",
	style = "style",
	group = "group",
	description = "description",
}
