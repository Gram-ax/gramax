import type Context from "@core/Context/Context";
import type { Workspace } from "@ext/workspace/Workspace";
import { catalogResourceId } from "./catalogResourceId";

/** A catalog a broadcast can be about: published to a git storage GES knows as a resource. */
export const catalogOf = async (workspace: Workspace, ctx: Context, catalogName: string) => {
	const catalog = await workspace.getCatalog(catalogName, ctx);
	const resourceId = catalog && (await catalogResourceId(catalog));
	return resourceId ? { catalog, resourceId } : null;
};
