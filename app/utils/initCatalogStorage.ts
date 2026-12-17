import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import { collectPendingAutoLfsPatterns } from "@core/GitLfs/logic/collectCatalogAutoLfsPatterns";
import { applyWorkspaceLfsMigration } from "@ext/enterprise/lfs/workspaceLfsMigration";
import { initEnterpriseStorage } from "@ext/enterprise/utils/initEnterpriseStorage";
import { initEnterpriseCloudStorage } from "@ext/enterprise-cloud/utils/initEnterpriseCloudStorage";
import { makeSourceApi } from "@ext/git/actions/Source/makeSourceApi";
import { span } from "@ext/loggers/opentelemetry";
import type StorageData from "@ext/storage/models/StorageData";
import isCatalogReadOnly from "@ext/workspace/utils/isCatalogReadOnly";
import assert from "assert";

export type InitCatalogStorageParams = {
	ctx: Context;
	catalogName: string;
	data: StorageData;
};

export const initCatalogStorage = async (
	app: Application,
	{ ctx, catalogName, data }: InitCatalogStorageParams,
	// Runs after the remote checks and returns the catalog name to initialize.
	prepareCatalog?: () => Promise<string>,
) => {
	const { rp, wm, em, amp, enterpriseCloudManager } = app;
	const workspace = wm.current();
	const services = app.settings.resolveServices(workspace);

	let catalog = await workspace.getContextlessCatalog(catalogName);
	if (!catalog) return;

	const cloudConfig = await enterpriseCloudManager.getConfig();
	const refreshPermissions =
		cloudConfig.url && cloudConfig.enabled !== false
			? await initEnterpriseCloudStorage(cloudConfig.url, data, amp.current())
			: await initEnterpriseStorage(em.getConfig().gesUrl, data, ctx, amp.current());

	await makeSourceApi(data.source, services?.auth?.endpoint)?.assertStorageExist(data);

	let activeCatalogName = catalogName;
	if (prepareCatalog) {
		activeCatalogName = await prepareCatalog();
		catalog = await workspace.getContextlessCatalog(activeCatalogName);
		assert(catalog, `Catalog not found: ${activeCatalogName}`);
	}

	const fp = workspace.getFileProvider();
	const repo = await rp.initNew(catalog, fp, data);
	const currentCatalog = await workspace.getContextlessCatalog(activeCatalogName);
	currentCatalog.setRepository(repo);
	await refreshPermissions?.();

	const user = rp.getSourceUserInfo(ctx, await repo.storage.getSourceName());
	if (user) await currentCatalog.events.emit("author-resolved", { catalog: currentCatalog, user });
	try {
		if (!(await isCatalogReadOnly(app, workspace, ctx, currentCatalog))) {
			const sourceData = rp.getSourceData(ctx, await repo.storage.getSourceName());
			if (sourceData) {
				// A failed scan must not skip the migration of the workspace's own patterns.
				const pending = await collectPendingAutoLfsPatterns(app, ctx, workspace, currentCatalog).catch((e) => {
					span()?.addEvent("lfs-pending-patterns-failed", { error: String(e) });
					return [];
				});
				await applyWorkspaceLfsMigration(workspace, currentCatalog, sourceData, pending);
			}
		}
	} catch (e) {
		span()?.addEvent("lfs-migration-failed", { error: String(e) });
	}
	return currentCatalog;
};
