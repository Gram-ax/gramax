import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import { assertCanMoveItem } from "@core/FileStructue/Catalog/CatalogBehavior";
import type { Category } from "@core/FileStructue/Category/Category";
import type { Item } from "@core/FileStructue/Item/Item";
import { hasBrokenOrders, orderChainAfter } from "@core/FileStructue/Item/ItemOrderUtils";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import { resolveRootCategory } from "@ext/localization/core/catalogExt";
import DragTree from "@ext/navigation/catalog/drag/logic/DragTree";
import DragTreeTransformer from "@ext/navigation/catalog/drag/logic/DragTreeTransformer";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import type { NodeModel } from "@minoru/react-dnd-treeview";
import assert from "assert";
import { Command } from "../../types/Command";

const chainOrders = (parent: Category, dragged: Item[], prev?: Item) =>
	orderChainAfter(
		parent.items.filter((i) => !dragged.includes(i)).map((i) => i.order),
		prev?.order ?? 0,
		dragged.length,
	);

const orderAfter = async (parent: Category, dragged: Item[], prev?: Item) => {
	if (hasBrokenOrders(parent.items.map((i) => i.order))) await parent.sortItems("force");
	let orders = chainOrders(parent, dragged, prev);
	if (!orders) {
		await parent.sortItems("force");
		orders = chainOrders(parent, dragged, prev);
	}
	assert(orders, `No room to order ${dragged.length} items in '${parent.ref.path.value}'`);
	for (const [i, item] of dragged.entries()) await item.setOrder(orders[i]);
};

const updateNavigation: Command<
	{
		ctx: Context;
		itemPath: string;
		catalogName: string;
		draggedItemPaths: string[];
		newLevNav: NodeModel<ItemLink>[];
		oldLevNav: NodeModel<ItemLink>[];
	},
	NodeModel<ItemLink>[]
> = Command.create({
	path: "catalog/updateNavigation",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ ctx, draggedItemPaths, itemPath, catalogName, newLevNav, oldLevNav }) {
		const { wm, resourceUpdaterFactory, sitePresenterFactory } = this._app;
		const workspace = wm.current();

		const catalog = await workspace.getContextlessCatalog(catalogName);
		const fp = workspace.getFileProvider();
		const sitePresenter = sitePresenterFactory.fromContext(ctx);
		const parseAllItems = sitePresenter.parseAllItems.bind(sitePresenter);
		const rootCategoryRef = resolveRootCategory(catalog, catalog.props, ctx.contentLanguage)?.ref;
		const dragTree = new DragTree(fp, resourceUpdaterFactory.withContext(ctx), rootCategoryRef);
		const ancestors = await dragTree.findOrderingAncestors(newLevNav, draggedItemPaths, catalog);
		if (!ancestors) return;
		const { dragged, parent, prev, newCategoryPath } = ancestors;
		for (const item of dragged)
			assertCanMoveItem({ source: catalog, item, parent: item.parent === parent ? undefined : parent });

		let newLogicPath: string;
		if (parent.type !== ItemType.article) {
			await orderAfter(parent, dragged, prev);
			newLogicPath = (await dragTree.drag(oldLevNav, newLevNav, draggedItemPaths, catalog, parseAllItems))
				.logicPath;
			await parent.sortItems();
		} else {
			const dragResult = await dragTree.drag(
				oldLevNav,
				newLevNav,
				draggedItemPaths,
				catalog,
				parseAllItems,
				parent,
				newCategoryPath,
			);
			newLogicPath = dragResult.logicPath;
			const category = catalog.findItemByItemPath<Category>(newCategoryPath);
			const movedItems = dragResult.movedItemRefs.map((ref) => catalog.findItemByItemRef(ref));
			await orderAfter(category, movedItems);
			await category.sortItems();
		}
		return DragTreeTransformer.getRenderDragNav(
			await sitePresenter.getCatalogNav(
				catalog,
				newLogicPath ? catalog.findArticle(newLogicPath, [])?.ref.path.value : itemPath,
			),
		);
	},

	params(ctx, q, body) {
		const catalogName = q.catalogName;
		const itemPath = q.itemPath;
		const data = body as { draggedItemPaths: string[]; old: NodeModel<ItemLink>[]; new: NodeModel<ItemLink>[] };
		assert(Array.isArray(data.draggedItemPaths), "updateNavigation expects draggedItemPaths to be an array");
		return {
			ctx,
			itemPath,
			draggedItemPaths: data.draggedItemPaths,
			catalogName,
			newLevNav: data.new,
			oldLevNav: data.old,
		};
	},
});

export default updateNavigation;
