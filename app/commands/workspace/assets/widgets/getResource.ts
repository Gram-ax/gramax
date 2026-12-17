import { withWidgetCacheLock } from "@app/commands/enterpriseCloud/widgetCacheLock";
import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { isAbortError } from "@core/utils/isAbortError";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import { allLayoutWidgets } from "@ext/workspace/layout/validateHomeSections";
import { isWidgetId, isWidgetResourceName } from "@ext/workspace/layout/widgetFiles";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";

/** An empty body: the file is not on this device. */
const getResource: Command<{ workspacePath: WorkspacePath; id: string; name: string; signal?: AbortSignal }, Buffer> =
	Command.create({
		path: "workspace/assets/widgets/getResource",
		kind: ResponseKind.file,

		async do({ workspacePath, id, name, signal }) {
			const assets = this._app.wm.getWorkspaceAssets(workspacePath);
			if (!assets || !isWidgetId(id) || !isWidgetResourceName(name)) return Buffer.alloc(0);
			const local = await assets.widgets.getResource(id, name);
			if (local !== null) return local;
			const config = this._app.wm.getWorkspaceConfig(workspacePath).config.inner();
			const widget = allLayoutWidgets(config.layout).get(id);
			if (
				!config.enterpriseCloud?.url &&
				config.enterprise?.gesUrl &&
				config.enterprise.widgetResourcesEnabled !== undefined
			) {
				try {
					return (
						(await new EnterpriseApi(config.enterprise.gesUrl).getWidgetResource(id, name, signal)) ??
						Buffer.alloc(0)
					);
				} catch (error) {
					if (isAbortError(error)) throw error;
					throw new DefaultError(t("widget-resource-unavailable"), undefined, { logCause: false }, true);
				}
			}
			if (!config.enterpriseCloud?.url || !widget?.hash) return Buffer.alloc(0);
			try {
				const bytes = await new GesCloudApi(config.enterpriseCloud.url).getWidgetResource(
					id,
					widget.hash,
					name,
					signal,
				);
				await withWidgetCacheLock(assets.widgets, id, async () => {
					const cached = await assets.widgets.getCloudContent(id);
					if (cached?.hash === widget.hash && !signal?.aborted)
						await assets.widgets.setCloudResource(id, widget.hash, name, bytes);
				});
				return bytes;
			} catch {
				throw new DefaultError(t("widget-resource-unavailable"), undefined, { logCause: false }, true);
			}
		},

		params(_, q, _body, signal) {
			return { workspacePath: q.path, id: q.id, name: q.name, signal };
		},
	});

export default getResource;
