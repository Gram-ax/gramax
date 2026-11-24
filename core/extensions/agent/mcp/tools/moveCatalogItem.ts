import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Item } from "@core/FileStructue/Item/Item";
import type { ItemRef } from "@core/FileStructue/Item/ItemRef";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import AgentResourcesProvider from "../../core/agentResourcesProvider";
import { LinkAdapter } from "../parser/adapters/linkAdapter";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { CatalogItemLookup } from "../utils/catalogPaths";

type MoveCatalogItemInput = {
	catalogName: string;
	fromItemPath: string;
	toItemPath: string;
};

export async function runMoveCatalogItem({ app, ctx, input }: ToolExecutionContext): Promise<ToolExecutionResult> {
	const { catalogName, fromItemPath, toItemPath } = input as MoveCatalogItemInput;
	const readOnlyError = AgentResourcesProvider.readOnlyError(catalogName);
	if (readOnlyError) return fail(readOnlyError);

	try {
		const catalog = await app.wm.current().getCatalog(catalogName, ctx);
		const sourceItem = CatalogItemLookup.findItem(catalog, fromItemPath);
		if (!sourceItem) {
			return fail(AgentResourcesProvider.notFoundMessage(catalogName, fromItemPath));
		}

		const fromRef = sourceItem.ref.path;
		const toRef = catalog.getItemRefPath(new Path(LinkAdapter.toGramaxItemPath(toItemPath)));
		const targetType = LinkAdapter.isCategory(toItemPath) ? ItemType.category : ItemType.article;
		if (fromRef.compare(toRef)) {
			return fail("fromItemPath and toItemPath must be different");
		}

		if (CatalogItemLookup.findItem(catalog, toItemPath)) {
			return fail(`Target already exists`);
		}

		const { parentAgentItemPath } = CatalogItemLookup.parseItemPath(toItemPath);
		if (parentAgentItemPath) {
			const parentPath = parentAgentItemPath.replace(/\/+$/, "");
			const parentItem =
				CatalogItemLookup.findItem(catalog, parentAgentItemPath) ??
				CatalogItemLookup.findItem(catalog, parentPath);
			if (!parentItem) return fail(`Parent not found. itemPath: ${parentPath}`);
			if (parentItem.type !== ItemType.category) {
				return fail(
					`Parent is an article and cannot hold children. itemPath: ${parentPath}. ` +
						`Convert it first: move_catalog_item with fromItemPath "${parentPath}" and toItemPath "${parentPath}/", then repeat this move.`,
				);
			}
		}

		if (sourceItem.type === ItemType.category) {
			if (targetType === ItemType.article) {
				return fail("Converting category to article is not supported");
			}
			const sourceDir = sourceItem.ref.path.parentDirectoryPath;
			const targetDir = toRef.parentDirectoryPath;
			if (targetDir.startsWith(sourceDir)) {
				return fail("Cannot move category inside itself");
			}
		}

		const fromLookup = CatalogItemLookup.fromCatalogItem(catalog, sourceItem).asAgentJSON();
		const toItemRef: ItemRef = {
			path: toRef,
			storageId: sourceItem.ref.storageId,
		};
		const baseCatalog = catalog.deref;
		const resourceUpdater = app.resourceUpdaterFactory.withContext(ctx);

		let resultItem: Item;
		if (sourceItem.type !== targetType) {
			baseCatalog.assertCanMove(sourceItem, toItemRef, targetType);
			const category = await baseCatalog.createCategoryByArticle(resourceUpdater, sourceItem as Article);
			if (!category.ref.path.compare(toRef)) {
				resultItem = await baseCatalog.moveItem(category.ref, toItemRef, resourceUpdater, [category.ref]);
			} else {
				resultItem = category;
			}
		} else {
			resultItem = await baseCatalog.moveItem(sourceItem.ref, toItemRef, resourceUpdater, [sourceItem.ref]);
		}

		await app.wm.current().refreshCatalog(catalog.name);
		const refreshedCatalog = await app.wm.current().getCatalog(catalogName, ctx);
		const refreshedItem = refreshedCatalog.findItemByItemPath(resultItem.ref.path);
		if (!refreshedItem) {
			return fail(`Moved item not found after refresh. itemPath: ${toItemPath}`);
		}

		return ok(
			{
				type: refreshedItem.type,
				from: fromLookup,
				to: CatalogItemLookup.fromCatalogItem(refreshedCatalog, refreshedItem).asAgentJSON(),
			},
			{ refreshPage: true },
		);
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(`Failed to move item: ${msg}`);
	}
}
