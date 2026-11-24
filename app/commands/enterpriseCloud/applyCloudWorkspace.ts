import type Application from "@app/types/Application";
import { deepEqual } from "@core/utils/deepEqual";
import { allLayoutWidgets } from "@ext/workspace/layout/validateHomeSections";
import type { WorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import { withWidgetCacheLock } from "./widgetCacheLock";

/** Applies Cloud layout metadata and removes caches of widgets no longer referenced. */
export const applyCloudWorkspace = async (
	app: Pick<Application, "wm">,
	path: string,
	remote: Pick<WorkspaceConfig, "layout"> & { widgetStorageConfigured?: boolean },
): Promise<boolean> => {
	const config = app.wm.getWorkspaceConfig(path).config;
	const previous = config.inner().layout;
	const layout = remote.layout;
	const assets = app.wm.getWorkspaceAssets(path).widgets;
	const previousIds = Array.from(allLayoutWidgets(previous).keys());
	const keptIds = Array.from(allLayoutWidgets(layout).keys());
	for (const id of previousIds.filter((id) => !keptIds.includes(id)))
		await withWidgetCacheLock(assets, id, () => assets.sync([], [id], []));
	const layoutChanged = !deepEqual(previous, layout);
	const cloud = config.inner().enterpriseCloud;
	const storageChanged = cloud && cloud.widgetStorageConfigured !== (remote.widgetStorageConfigured === true);
	if (storageChanged)
		config.set("enterpriseCloud", { ...cloud, widgetStorageConfigured: remote.widgetStorageConfigured === true });
	if (layoutChanged) {
		config.set("layout", layout);
	}
	if (layoutChanged || storageChanged) await config.save();
	return layoutChanged || Boolean(storageChanged) || previousIds.some((id) => !keptIds.includes(id));
};
