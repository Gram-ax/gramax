import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Category } from "@core/FileStructue/Category/Category";
import type { ItemRef } from "@core/FileStructue/Item/ItemRef";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { MakeResourceUpdater } from "@core/Resource/ResourceUpdaterFactory";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import { addEvent, Level, trace, traced } from "@ext/loggers/opentelemetry";
import type { NodeModel } from "@minoru/react-dnd-treeview";
import assert from "assert";
import type { Catalog } from "../../../../../logic/FileStructue/Catalog/Catalog";
import itemRefUtils from "../../../../../logic/utils/itemRefUtils";
import type { ItemLink } from "../../../NavigationLinks";
import DragTreeTransformer from "./DragTreeTransformer";
import getMovements from "./Movement/getMovements";

class DragTree {
	constructor(
		private _fp: FileProvider,
		private _makeResourceUpdater: MakeResourceUpdater,
		private _rootCategoryRef?: ItemRef,
	) {}

	@trace({ level: Level.Internal, omitArgs: true })
	public async findOrderingAncestors(newNav: NodeModel<ItemLink>[], draggedItemPaths: string[], catalog: Catalog) {
		const paths = new Set(draggedItemPaths);
		const items = [DragTreeTransformer.getRootItem(), ...newNav];

		const firstNode = items.find((item) => paths.has(item.data?.ref.path));
		if (!firstNode) return;

		const siblings = items.filter((i) => i.parent === firstNode.parent);
		const draggedNodes = siblings.filter((i) => paths.has(i.data?.ref.path));
		if (draggedNodes.length !== paths.size) return;

		const dragged = draggedNodes.map((node) => catalog.findItemByItemRef(this._getItemRef(node, catalog)));
		const parentNode = items.find((item) => item.id === firstNode.parent);
		if (!parentNode) return;

		const parent = catalog.findItemByItemRef<Category>(this._getItemRef(parentNode, catalog));

		const prevNode = siblings[siblings.indexOf(draggedNodes[0]) - 1];
		const prevItem = prevNode && catalog.findItemByItemRef(this._getItemRef(prevNode, catalog));

		if (dragged.some((item) => !item) || !parent) return;

		const newCategoryPath =
			parent.type === ItemType.article ? await this._getCategoryByArticle(catalog, parent, newNav) : undefined;

		return {
			dragged,
			prev: prevItem,
			parent,
			newCategoryPath,
		};
	}

	private async _getCategoryByArticle(catalog: Catalog, parent: Category, newNav: NodeModel<ItemLink>[]) {
		const path = await catalog.categoryPathByArticle(parent);
		newNav.find((i) => i.data.ref.path === parent.ref.path.value).data.ref.path = path.value;
		return path;
	}

	@trace({ level: Level.Internal, omitArgs: true })
	public async drag(
		oldLevNav: NodeModel<ItemLink>[],
		newLevNav: NodeModel<ItemLink>[],
		draggedItemPaths: string[],
		catalog: Catalog,
		parseAllItems: (catalog: Catalog) => Promise<Catalog>,
		parentArticle?: Article,
		newCategoryPath?: Path,
	) {
		const currentItem = oldLevNav.find((a) => a.data.isCurrentLink);
		const logicPath = currentItem && RouterPathProvider.getLogicPath(currentItem.data.pathname);
		const rootItem = DragTreeTransformer.getRootItem();

		await parseAllItems(catalog);

		const paths = new Set(draggedItemPaths);
		const movements = traced("getMovements", { level: Level.Internal }, () =>
			getMovements<ItemLink>([rootItem, ...oldLevNav], [rootItem, ...newLevNav]).filter((movement) =>
				paths.has(movement.moveItem.data?.ref.path),
			),
		);
		if (!movements.length) return { logicPath: "", movedItemRefs: [] };
		let draggedItemRef: { oldLogicPath: string; newItemRef: ItemRef };
		const movedItemRefs: ItemRef[] = [];

		catalog.repo?.pauseGitStaging();

		try {
			if (parentArticle)
				await catalog.createCategoryByArticle(this._makeResourceUpdater, parentArticle, newCategoryPath);

			for (const movement of movements) {
				const { moveItem, newList, oldList } = movement;
				const newParentItem = newList[newList.length - 2];
				const oldParentItem = oldList[oldList.length - 2];
				if (oldParentItem.id === newParentItem.id) continue;

				const moveItemRef = this._getItemRef(moveItem, catalog);
				const item = catalog.findItemByItemRef(moveItemRef);
				assert(item, `Navigation item '${moveItemRef.path.value}' wasn't found in catalog`);

				const newParentItemRef = this._getItemRef(newParentItem, catalog);
				const newWebsRef = catalog.findCategoryByItemRef(newParentItemRef)?.items?.map((i) => i.ref) ?? [];
				const newItemRef = itemRefUtils.move(newParentItemRef, moveItemRef, item.type, newWebsRef);

				if (currentItem && `${logicPath}/`.startsWith(`${item.logicPath}/`))
					draggedItemRef = { oldLogicPath: item.logicPath, newItemRef };

				addEvent("move", Level.Internal, {
					currentItemNotNull: !!currentItem,
					itemLogicPath: `${logicPath}/`.startsWith(`${item.logicPath}/`),
					draggedItemRefOld: draggedItemRef?.oldLogicPath,
					draggedItemRefNew: draggedItemRef?.newItemRef.path.value,
				});

				const movedItem = await catalog.moveItem(moveItemRef, newItemRef, this._makeResourceUpdater, [
					moveItemRef,
				]);
				movedItemRefs.push(movedItem.ref);
			}

			await this._fp.deleteEmptyDirs(catalog.getRootCategoryDirectoryPath());
		} finally {
			await catalog.repo?.resumeGitStaging();
		}

		if (draggedItemRef) {
			return {
				logicPath: logicPath.replace(
					draggedItemRef.oldLogicPath,
					catalog.findItemByItemRef(draggedItemRef.newItemRef).logicPath,
				),
				movedItemRefs,
			};
		}

		return { logicPath, movedItemRefs };
	}

	// The synthetic ROOT node (id === 0) must resolve to the category the nav
	// tree is actually rooted on. For a secondary language that is the language
	// category (catalog/<lang>), not the true catalog root — otherwise dragging
	// to the top level drops the /<lang>/ segment (#192). Falls back to the true
	// root when no language root is provided (primary language / single-language).
	private _getItemRef = (item: NodeModel<ItemLink>, catalog: Catalog) =>
		item.id ? itemRefUtils.parseRef(item.data.ref) : (this._rootCategoryRef ?? catalog.getRootCategoryRef());
}

export default DragTree;
