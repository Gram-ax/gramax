import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import isCatalogListed from "@core/FileStructue/Catalog/isCatalogListed";
import { getAccessibleCatalogs } from "@ext/security/logic/getAccessibleCatalogs";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";

type AgentCatalogSummary = { name: string; title: string; description?: string };

export function listAgentCatalogs(app: Application, ctx: Context): AgentCatalogSummary[] {
	return getAccessibleCatalogs(ctx.user, app.wm.current().getAllCatalogs().values())
		.filter(isCatalogListed)
		.map((entry) => ({
			name: entry.name,
			title: entry.props.title ?? entry.name,
			...(entry.props.description ? { description: entry.props.description } : {}),
		}))
		.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

export async function runListCatalogs({ app, ctx }: ToolExecutionContext): Promise<ToolExecutionResult> {
	try {
		return ok({ catalogs: listAgentCatalogs(app, ctx) });
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(`Failed to list catalogs: ${msg}`);
	}
}
