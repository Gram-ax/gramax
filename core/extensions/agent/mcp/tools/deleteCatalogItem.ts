import { deleteItemWithFiles } from "@core/Resource/itemFiles";
import itemFilesDeps from "@core/Resource/itemFilesDeps";
import AgentResourcesProvider from "../../core/agentResourcesProvider";
import { LinkAdapter } from "../parser/adapters/linkAdapter";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { CatalogFragments } from "../utils/catalogFragments";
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
		const fragment = await CatalogFragments.identify(
			catalog,
			item,
			await CatalogFragments.workspaceTools(app, ctx),
		);
		const usage = fragment ? { usage: await CatalogFragments.usage(app, ctx, fragment) } : {};
		const { parser, parserContextFactory } = app;
		if (AgentResourcesProvider.isSkillItemPath(normalized)) {
			await catalog.customProviders.agentResourcesProvider.remove(
				item.ref.path.name,
				parser,
				parserContextFactory,
				ctx,
			);
		} else if (LinkAdapter.isFragmentItemPath(normalized)) {
			await catalog.customProviders.fragmentProvider.remove(
				item.ref.path.name,
				parser,
				parserContextFactory,
				ctx,
			);
		} else {
			await deleteItemWithFiles(itemFilesDeps(app, ctx, catalog), item.ref.path);
		}
		return ok({ ...lookup.asAgentJSON(), ...usage }, { refreshPage: true });
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(`Failed to delete item: ${msg}`);
	}
}
