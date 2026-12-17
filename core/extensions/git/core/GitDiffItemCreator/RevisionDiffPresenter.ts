import { CATEGORY_ROOT_FILENAME, MERGE_REQUEST_DIRECTORY_PATH } from "@app/config/const";
import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import type { ProviderItemRef } from "@ext/articleProvider/models/types";
import type { CategoryLink, ItemLink } from "@ext/navigation/NavigationLinks";
import type {
	DiffItemOrResource,
	DiffItemResourceCollection,
	DiffResource,
	ServiceFileGroupKind,
} from "@ext/VersionControl/model/Diff";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import assert from "assert";

export type RevisionDiffPresenterInit = {
	oldRoot: string;
	newRoot: string;
	oldItems: ItemLink[];
	newItems: ItemLink[];
	diffItems: DiffItemResourceCollection;
};

type DiffTreeItemName = {
	name: string;
};

export type TotalOverview = {
	deleted?: number;
	modified?: number;
	added?: number;
};

export type DiffTree = {
	data: DiffFlattenTreeAnyItem[];
	overview: TotalOverview;
	/** The live catalog cannot be written: a page compared with a commit is read-only either way. */
	isCatalogReadOnly?: boolean;
};

export type DiffTreeBreadcrumb = DiffTreeItemName & {
	link: string;
	path: string;
};

export type HasChilds = {
	childs: DiffTreeAnyItem[];
};

export type DiffTreeAnyItem = DiffTreeNode | DiffTreeItem;

export type DiffTreeNode = HasChilds & {
	type: "node";
	breadcrumbs: DiffTreeBreadcrumb[];
	logicpath: string;
	/** The group holds what a provider keeps outside the tree; the interface names it. */
	provider?: ArticleProviderType;
};

export type DiffFlattenTreeNode = Omit<DiffTreeNode, "childs"> & {
	hasChilds: boolean;
	indent: number;
};

export type DiffFlattenTreeItemType = Omit<DiffTreeItemType, "childs"> & {
	hasChilds: boolean;
	indent: number;
};

export type DiffFlattenTreeResourceType = Omit<DiffTreeResourceType, "childs"> & {
	hasChilds: boolean;
	indent: number;
};

export type DiffFlattenTreeItem = DiffFlattenTreeItemType | DiffFlattenTreeResourceType;

export type DiffFlattenTreeAnyItem = DiffFlattenTreeNode | DiffFlattenTreeItem;

type DiffTreeItemBase = DiffTreeItemName & {
	icon?: string;
	pathname: string;
	filepath: {
		new: string;
		old: string;
	};
	overview: {
		added: number;
		removed: number;
		isLfs: boolean;
		size: number;
		status: FileStatus;
	};
	isChanged: boolean;
};

type DiffTreeItemType = Omit<DiffTreeItemBase, "pathname"> &
	HasChilds & {
		/** Absent for an article the navigation never points at: a provider keeps its own outside the tree. */
		pathname?: string;
		provider?: ProviderItemRef;
		/**
		 * The article's pathname in the live catalog, set when the tree is read from a commit (`pathname` then names
		 * the catalog in that commit). Comments are keyed by it.
		 */
		livePathname?: string;
		type: "item";
		logicpath: string;
		resources: DiffResource[];
	};

type DiffTreeResourceType = Omit<DiffTreeItemBase, "pathname"> &
	HasChilds & {
		pathname?: undefined;
		type: "resource";
		parentPath?: DiffResource["parentPath"];
		resources?: DiffResource[];
		/** The row stands for a group of service files. */
		isService?: boolean;
		/** The service file row this file is published with, as `parentPath` names an article for its images. */
		ownerPath?: string;
	};

export type DiffTreeItem = DiffTreeItemType | DiffTreeResourceType;

const SERVICE_GROUP_ICONS: Record<ServiceFileGroupKind, string> = {
	"catalog-settings": "folder-cog",
	"merge-request": "git-pull-request-arrow",
};

const DIFF_ITEM_ICONS = {
	json: "settings",
	yaml: "settings",
	yml: "settings",
	mp3: "file-music",
	wav: "file-music",
	ogg: "file-music",
	mp4: "file-video",
	mpg: "file-video",
	avi: "file-video",
	jpg: "file-image",
	jpeg: "file-image",
	png: "file-image",
	gif: "file-image",
	svg: "file-image",
	puml: "file-image",
	mermaid: "file-image",
	bpmn: "file-image",
	webp: "file-image",
	ico: "file-image",
	pdf: "file-type",
	doc: "file-type",
	docx: "file-type",
	xls: "file-type",
	xlsx: "file-type",
};

export default class RevisionDiffPresenter {
	private _newRoot: string;
	private _oldRoot: string;
	private _newItems: ItemLink[];
	private _oldItems: ItemLink[];

	private _items: DiffItemResourceCollection;
	private _links: ItemLink[];
	private _root: string;

	constructor(init: RevisionDiffPresenterInit) {
		this._newRoot = init.newRoot;
		this._oldRoot = init.oldRoot;
		this._newItems = init.newItems;
		this._oldItems = init.oldItems;
		this._items = init.diffItems;
	}

	present(): DiffTree {
		this._root = this._newRoot;
		this._links = this._newItems;
		const overview = this._countTotalOverview();

		const newFlat = this._collectItemsFlat(false);

		const resources = this._items.resources;
		this._links = this._oldItems;
		this._root = this._oldRoot;
		this._items = {
			items: this._items.items.filter((i) => i.status === FileStatus.delete),
			resources: [],
		};

		const oldFlat = this._collectItemsFlat(true);

		this._mergeFlatInto(newFlat, oldFlat);
		resources.forEach((r) => {
			const row = this._transformIntoResource(r);
			const owned = row.childs.filter((file) => file.type !== "node").map((file) => this._toFlatItem(file, 1));
			newFlat.push(this._toFlatItem(row, 0), ...owned);
		});
		return { data: newFlat, overview };
	}

	private _collectItemsFlat(old: boolean): DiffFlattenTreeAnyItem[] {
		assert(this._items, "diffItems is required to not be undefined");
		assert(this._links, "links is required to not be undefined");

		const paths = this._items.items.map((item) =>
			old ? item.filePath.oldPath || item.filePath.path : item.filePath.path,
		);
		// The walk takes the paths it placed out of the list. What is left is either an article this
		// pass has no navigation for -- a deletion, which the other pass places -- or one no navigation
		// will ever have, and only the second kind is ours to emit.
		const linked = this._walkFlat(paths, this._links, 0);
		const unlinked = paths
			.map((path) => this._transformIntoUnlinkedItem(path))
			.filter((item) => item?.type === "item" && item.provider);

		return [...linked, ...this._groupByProvider(unlinked)];
	}

	private _groupByProvider(items: DiffTreeItem[]): DiffFlattenTreeAnyItem[] {
		const grouped = new Map<ArticleProviderType, DiffTreeItem[]>();
		const ungrouped: DiffTreeItem[] = [];

		for (const item of items) {
			const provider = item.type === "item" ? item.provider : null;
			if (!provider) ungrouped.push(item);
			else grouped.set(provider.type, [...(grouped.get(provider.type) ?? []), item]);
		}

		const flat = ungrouped.map((item) => this._toFlatItem(item, 0));
		for (const [provider, groupItems] of grouped) {
			const node: DiffTreeNode = { type: "node", breadcrumbs: [], logicpath: provider, provider, childs: [] };
			flat.push(this._toFlatNode(node, 0, true));
			flat.push(...groupItems.map((item) => this._toFlatItem(item, 1)));
		}

		return flat;
	}

	private _transformIntoUnlinkedItem(filepath: string): DiffTreeItem {
		const diffItem = this._items.items.find(
			(item) => item.filePath.path === filepath || item.filePath.oldPath === filepath,
		);
		if (!diffItem) return null;

		return {
			name: this._resolveTitle(diffItem.title, filepath),
			filepath: {
				new: diffItem.filePath.path,
				old: diffItem.filePath.oldPath || diffItem.filePath.path,
			},
			logicpath: filepath,
			type: "item",
			provider: diffItem.provider,
			isChanged: diffItem.isChanged,
			resources: diffItem.resources || [],
			overview: {
				added: diffItem.added ?? 0,
				removed: diffItem.deleted ?? 0,
				isLfs: diffItem.isLfs,
				size: diffItem.size,
				status: diffItem.status,
			},
			childs: diffItem.resources?.map((resource) => this._transformIntoResource(resource)) ?? [],
		};
	}

	private _walkFlat(
		filepaths: string[],
		items: ItemLink[],
		indent: number,
		parentBreadcrumbs?: DiffTreeBreadcrumb[],
	): DiffFlattenTreeAnyItem[] {
		const result: DiffFlattenTreeAnyItem[] = [];

		for (const item of items) {
			if (filepaths.length === 0) break;

			const resolved = this._filterItemByPaths(filepaths, item);
			const entry = resolved ? this._transformIntoItem(resolved) : null;

			let nodeOutput: DiffFlattenTreeAnyItem[] = [];
			if (item.type === ItemType.category) {
				const currentBreadcrumb = this._transformIntoBreadcrumb(item);
				const accumulatedBreadcrumbs = (parentBreadcrumbs ?? []).concat(currentBreadcrumb);

				const childsFlat = this._walkFlat(
					filepaths,
					(item as CategoryLink).items,
					indent + 1,
					accumulatedBreadcrumbs,
				);

				if (childsFlat.length > 0) {
					const node = this._createNode(item, entry ? [] : [currentBreadcrumb]);
					const directChildIndent = indent + 1;
					const directChildren = childsFlat.filter((c) => c.indent === directChildIndent);
					const isPart = directChildren.length === 1;
					const firstDirectChild = directChildren[0];
					const isRootOrPartOfBreadcrumbChain =
						!parentBreadcrumbs?.length || (parentBreadcrumbs.length > 0 && node.breadcrumbs.length > 0);
					const hasMeaningfulBreadcrumbs =
						node.breadcrumbs.length > 0 && node.breadcrumbs.some((b) => (b.name ?? "").trim().length > 0);

					if (
						isPart &&
						firstDirectChild.type === "node" &&
						isRootOrPartOfBreadcrumbChain &&
						hasMeaningfulBreadcrumbs
					) {
						nodeOutput = childsFlat.map((c) => {
							const withIndent = { ...c, indent: c.indent - 1 };
							if (c.type === "node" && node.breadcrumbs.length > 0) {
								return { ...withIndent, breadcrumbs: [...node.breadcrumbs, ...c.breadcrumbs] };
							}
							return withIndent;
						});
					} else if (node.breadcrumbs.length > 0) {
						nodeOutput = [this._toFlatNode(node, indent, childsFlat.length > 0), ...childsFlat];
					} else {
						nodeOutput = childsFlat;
					}
				}
			}

			if (entry) {
				const resourcesFlat = entry.childs
					.filter((c) => c.type !== "node")
					.map((c) => this._toFlatItem(c, indent + 1));
				result.push(this._toFlatItem(entry, indent));
				result.push(...nodeOutput);
				result.push(...resourcesFlat);
			} else if (nodeOutput.length > 0) {
				result.push(...nodeOutput);
			}
		}

		return result;
	}

	private _toFlatNode(node: DiffTreeNode, indent: number, hasChilds = false): DiffFlattenTreeNode {
		const { childs, ...rest } = node;
		return { ...rest, indent, hasChilds };
	}

	private _toFlatItem(item: DiffTreeItem, indent: number): DiffFlattenTreeAnyItem {
		const { childs, ...rest } = item;
		return { ...rest, indent, hasChilds: childs.length > 0 };
	}

	private _mergeFlatInto(newFlat: DiffFlattenTreeAnyItem[], oldFlat: DiffFlattenTreeAnyItem[]): void {
		let i = 0;
		while (i < oldFlat.length) {
			const oldItem = oldFlat[i];

			if (oldItem.type === "item" || oldItem.type === "resource") {
				const existsInNew = newFlat.some(
					(n) => (n.type === "item" || n.type === "resource") && n.filepath.old === oldItem.filepath.old,
				);
				if (!existsInNew) newFlat.push(oldItem);
				i++;
				continue;
			}

			const { subtree: oldSubtree, endIndex: oldEnd } = this._extractSubtree(oldFlat, i);
			i = oldEnd;

			const newIdx = newFlat.findIndex(
				(n) => (n.type === "node" && n.logicpath === oldItem.logicpath) || this._isSectionPageOf(n, oldSubtree),
			);

			if (newIdx === -1) {
				newFlat.push(oldItem, ...oldSubtree);
				continue;
			}

			const { subtree: newSubtree, endIndex: newEnd } = this._extractSubtree(newFlat, newIdx);
			this._mergeFlatInto(newSubtree, oldSubtree);
			newFlat.splice(newIdx + 1, newEnd - newIdx - 1, ...newSubtree);
		}
	}

	/** A section whose page changed too is a row of the new tree, not a node: its deleted articles go under it. */
	private _isSectionPageOf(row: DiffFlattenTreeAnyItem, subtree: DiffFlattenTreeAnyItem[]): boolean {
		if (row.type !== "item" || !row.filepath.new.endsWith(`/${CATEGORY_ROOT_FILENAME}`)) return false;
		const folder = row.filepath.new.slice(0, -CATEGORY_ROOT_FILENAME.length);
		const files = subtree.flatMap((entry) => (entry.type === "node" ? [] : [entry.filepath.old]));
		return files.length > 0 && files.every((path) => path.startsWith(folder));
	}

	private _extractSubtree(
		flat: DiffFlattenTreeAnyItem[],
		startIndex: number,
	): { subtree: DiffFlattenTreeAnyItem[]; endIndex: number } {
		const parentIndent = flat[startIndex].indent;
		const subtree: DiffFlattenTreeAnyItem[] = [];
		let i = startIndex + 1;

		while (i < flat.length && flat[i].indent > parentIndent) {
			subtree.push(flat[i]);
			i++;
		}

		return { subtree, endIndex: i };
	}

	private _filterItemByPaths(filepaths: string[], link: ItemLink | CategoryLink): ItemLink | null {
		const index = filepaths.findIndex((p) => this._resolveFullPath(p) === link.ref.path);

		if (index !== -1) {
			filepaths.splice(index, 1);
			return link;
		}

		return null;
	}

	private _createNode(item: ItemLink, breadcrumbs?: DiffTreeBreadcrumb[]): DiffTreeNode {
		return {
			type: "node",
			breadcrumbs: breadcrumbs || [],
			logicpath: item.pathname.split("/").slice(5).join("/"),
			childs: [],
		};
	}

	private _transformIntoItem(item: ItemLink): DiffTreeItem {
		assert(item);
		const name = this._resolveTitle(item.title, item.ref.path);

		const diffItem = this._items.items.find((i) => this._resolveFullPath(i.filePath.path) === item.ref.path);
		assert(item, `DiffItem is expected, but not found for breadcrumb ${item.ref.path}`);

		const childs = diffItem.resources?.map((r) => this._transformIntoResource(r));
		const logicpath = item.pathname.split("/").slice(5).join("/");

		return {
			name,
			pathname: item.pathname,
			filepath: {
				new: diffItem.filePath.path,
				old: diffItem.filePath.oldPath || diffItem.filePath.path,
			},
			logicpath,
			type: "item",
			isChanged: diffItem.isChanged,
			resources: diffItem.resources || [],
			overview: {
				added: diffItem.added ?? 0,
				removed: diffItem.deleted ?? 0,
				isLfs: diffItem.isLfs,
				size: diffItem.size,
				status: diffItem.status,
			},
			childs,
		};
	}

	private _transformIntoResource(resource: DiffResource, ownerPath?: string): DiffTreeItem {
		const name = this._resolveTitle(resource.title, resource.filePath.path);

		return {
			name,
			icon: resource.serviceGroup
				? SERVICE_GROUP_ICONS[resource.serviceGroup]
				: this._resolveFileIcon(resource.filePath.path),
			isService: resource.serviceGroup !== undefined,
			resources: resource.resources,
			ownerPath,
			filepath: {
				new: resource.filePath.path,
				old: resource.filePath.oldPath || resource.filePath.path,
			},
			type: "resource",
			isChanged: resource.isChanged,
			parentPath: resource.parentPath,
			overview: {
				added: resource.added,
				removed: resource.deleted,
				isLfs: resource.isLfs,
				size: resource.size,
				status: resource.status,
			},
			childs:
				resource.resources?.map((owned) => this._transformIntoResource(owned, resource.filePath.path)) ?? [],
		};
	}

	private _countTotalOverview() {
		assert(this._items, "diffItems should be set at this point");

		const init: TotalOverview = { deleted: 0, modified: 0, added: 0 };

		const callback = (prev: TotalOverview, curr: DiffItemOrResource) => {
			if (curr.status === FileStatus.delete) prev.deleted++;
			if (curr.status === FileStatus.modified || curr.status === FileStatus.rename) prev.modified++;
			if (curr.status === FileStatus.new) prev.added++;
			curr.resources?.reduce(callback, prev);

			return prev;
		};

		this._items.items?.reduce(callback, init);
		this._items.resources?.reduce(callback, init);

		return init;
	}

	private _transformIntoBreadcrumb(item: ItemLink): DiffTreeBreadcrumb {
		const name = this._resolveTitle(item.title, item.ref.path);
		return { name, link: item.pathname, path: item.ref.path };
	}

	private _resolveTitle(title?: string, path?: string, oldPath?: string): string {
		return title || path?.split("/").pop() || oldPath?.split("/").pop();
	}

	private _resolveFileIcon(path: string): string | null {
		if (path.startsWith(`${MERGE_REQUEST_DIRECTORY_PATH.value}/`)) return "git-pull-request-arrow";
		const ext = new Path(path).extension;
		return DIFF_ITEM_ICONS[ext] || "binary";
	}

	private _resolveFullPath(path: string): string {
		return `${this._root}/${path}`;
	}
}
