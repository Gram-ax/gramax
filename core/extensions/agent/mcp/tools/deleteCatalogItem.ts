import { deleteItemWithFiles } from "@core/Resource/itemFiles";
import itemFilesDeps from "@core/Resource/itemFilesDeps";
import AgentResourcesProvider from "../../core/agentResourcesProvider";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { CatalogItemLookup } from "../utils/catalogPaths";

type DeleteCatalogItemInput = {
	catalogName: string;
	itemPath: string;
};

export async function runDeleteCatalogItem({ app, ctx, input }: ToolExecutionContext): Promise<ToolExecutionResult> {
	const { catalogName, itemPath } = input as DeleteCatalogItemInput;
	const readOnlyError = AgentResourcesProvider.readOnlyError(catalogName);
	if (readOnlyError) return fail(readOnlyError);
	try {
		const catalog = await app.wm.current().getCatalog(catalogName, ctx);
		const normalized = CatalogItemLookup.normalizePath(itemPath);
		const resolved = await CatalogItemLookup.resolve(catalog, catalogName, itemPath);
		if (!resolved) return fail(AgentResourcesProvider.notFoundMessage(catalogName, itemPath));
		const { item, lookup } = resolved;
		if (AgentResourcesProvider.isSkillItemPath(normalized)) {
			await catalog.customProviders.agentResourcesProvider.remove(
				item.ref.path.name,
				app.parser,
				app.parserContextFactory,
				ctx,
			);
		} else {
			await deleteItemWithFiles(itemFilesDeps(app, ctx, catalog), item.ref.path);
		}
		return ok(lookup.asAgentJSON(), { refreshPage: true });
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(`Failed to delete item: ${msg}`);
	}
}
