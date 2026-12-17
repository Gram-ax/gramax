import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import { logError } from "@ext/loggers/opentelemetry";
import type { HomeLayoutEditScope } from "@ext/workspace/layout/homeLayoutTypes";
import { renameCatalogInLayoutItems, resolveWorkspaceLayout } from "@ext/workspace/layout/workspaceLayout";
import type { Workspace } from "@ext/workspace/Workspace";
import type { WorkspaceLayoutItem } from "@ext/workspace/WorkspaceConfig";

const pending = new WeakMap<ReturnType<Workspace["yaml"]>, Promise<void>>();

export const syncRenamedCatalogLayout = async (
	app: Pick<Application, "rp">,
	workspace: Workspace,
	ctx: Context,
	prevName: string,
	nextName: string,
): Promise<void> => {
	const config = workspace.yaml();
	const { enterprise, enterpriseCloud } = config.inner();
	if (!enterpriseCloud?.url && !enterprise?.gesUrl) return;

	// Each rename reads the latest server layout before replacing a whole view.
	const running = (pending.get(config) ?? Promise.resolve())
		.then(async () => {
			if (enterpriseCloud?.url) {
				const api = new GesCloudApi(enterpriseCloud.url);
				const { data, cause } = await api.getUserSettings();
				if (!data?.workspace) throw cause ?? new Error("Missing GES Cloud workspace settings");
				const layout = resolveWorkspaceLayout(data.workspace);
				const save = async (scope: HomeLayoutEditScope, items: WorkspaceLayoutItem[]) => {
					const renamed = renameCatalogInLayoutItems(items, prevName, nextName);
					if (renamed === items) return;
					// The server keeps the content of existing widgets when no widget payloads are sent.
					await api.saveWorkspaceLayout(scope, renamed, []).catch((error) => {
						logError("cloud-catalog-layout-rename-failed", error, { scope, prevName, nextName });
					});
				};
				await save("global", layout.items);
				if (layout.personal) await save("personal", layout.personal.items);
				return;
			}

			const gesUrl = enterprise.gesUrl;
			const api = new EnterpriseApi(gesUrl);
			const remote = await api.getClientWorkspace();
			if (!remote) throw new Error("Missing GES workspace settings");
			const { items } = resolveWorkspaceLayout(remote);
			const renamed = renameCatalogInLayoutItems(items, prevName, nextName);
			if (renamed === items) return;
			const source = getEnterpriseSourceData(app.rp.getSourceDatas(ctx, workspace.path()), gesUrl);
			if (!source?.token) throw new Error("Enterprise workspace authentication is unavailable");
			await api.saveWorkspaceLayout(source.token, renamed);
		})
		.catch((error) => {
			// The catalog has already moved; publishing still has to proceed under its new name.
			logError("catalog-layout-rename-sync-failed", error, { prevName, nextName });
		});
	pending.set(config, running);
	try {
		await running;
	} finally {
		if (pending.get(config) === running) pending.delete(config);
	}
};
