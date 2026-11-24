import isCatalogListed from "@core/FileStructue/Catalog/isCatalogListed";
import { getAccessibleCatalogs } from "@ext/security/logic/getAccessibleCatalogs";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";

export async function runListCatalogs({ app, ctx }: ToolExecutionContext): Promise<ToolExecutionResult> {
	try {
		const wm = app.wm.current();
		const catalogs = getAccessibleCatalogs(ctx.user, wm.getAllCatalogs().values())
			.filter(isCatalogListed)
			.map((entry) => ({
				name: entry.name,
				title: entry.props.title ?? entry.name,
				...(entry.props.description ? { description: entry.props.description } : {}),
			}))
			.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
		return ok({ catalogs });
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(`Failed to list catalogs: ${msg}`);
	}
}
