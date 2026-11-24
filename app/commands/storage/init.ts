import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { WorkspacePermissionMiddleware } from "@core/Api/middleware/WorkspacePermissionMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { collectPendingAutoLfsPatterns } from "@core/GitLfs/logic/collectCatalogAutoLfsPatterns";
import { applyWorkspaceLfsMigration } from "@ext/enterprise/lfs/workspaceLfsMigration";
import { initEnterpriseStorage } from "@ext/enterprise/utils/initEnterpriseStorage";
import { initEnterpriseCloudStorage } from "@ext/enterprise-cloud/utils/initEnterpriseCloudStorage";
import { makeSourceApi } from "@ext/git/actions/Source/makeSourceApi";
import { span } from "@ext/loggers/opentelemetry";
import { configureCatalogPermission } from "@ext/security/logic/Permission/Permissions";
import type StorageData from "@ext/storage/models/StorageData";
import isCatalogReadOnly from "@ext/workspace/utils/isCatalogReadOnly";
import { Command } from "../../types/Command";

const init: Command<{ ctx: Context; catalogName: string; data: StorageData; articlePath?: Path }, string> =
	Command.create({
		path: "storage/init",

		middlewares: [new AuthorizeMiddleware(), new WorkspacePermissionMiddleware(configureCatalogPermission)],

		kind: ResponseKind.plain,

		async do({ ctx, catalogName, articlePath, data }) {
			const { rp, wm, em, amp, enterpriseCloudManager } = this._app;
			const workspace = wm.current();
			const services = this._app.settings.resolveServices(workspace);

			const catalog = await workspace.getContextlessCatalog(catalogName);
			if (!catalog) return;

			const cloudConfig = await enterpriseCloudManager.getConfig();
			if (cloudConfig.url && cloudConfig.enabled !== false)
				await initEnterpriseCloudStorage(cloudConfig.url, data, amp.current());
			else await initEnterpriseStorage(em.getConfig().gesUrl, data, ctx, amp.current());

			await makeSourceApi(data.source, services?.auth?.endpoint)?.assertStorageExist(data);
			const fp = workspace.getFileProvider();
			const repo = await rp.initNew(catalog, fp, data);
			const currentCatalog = await workspace.getContextlessCatalog(catalogName);
			currentCatalog.setRepository(repo);

			const user = rp.getSourceUserInfo(ctx, await repo.storage.getSourceName());
			if (user) await currentCatalog.events.emit("author-resolved", { catalog: currentCatalog, user });
			try {
				if (!(await isCatalogReadOnly(this._app, workspace, ctx, currentCatalog))) {
					const sourceData = rp.getSourceData(ctx, await repo.storage.getSourceName());
					if (sourceData) {
						// A failed scan must not skip the migration of the workspace's own patterns.
						const pending = await collectPendingAutoLfsPatterns(
							this._app,
							ctx,
							workspace,
							currentCatalog,
						).catch((e) => {
							span()?.addEvent("lfs-pending-patterns-failed", { error: String(e) });
							return [];
						});
						await applyWorkspaceLfsMigration(workspace, currentCatalog, sourceData, pending);
					}
				}
			} catch (e) {
				span()?.addEvent("lfs-migration-failed", { error: String(e) });
			}
			const item = articlePath ? currentCatalog.findItemByItemPath(articlePath) : undefined;
			return await currentCatalog.getPathname(item);
		},

		params(ctx, q, body) {
			const catalogName = q.catalogName;
			const articlePath = new Path(q.articlePath);
			return { ctx, catalogName, articlePath, data: body };
		},
	});

export default init;
