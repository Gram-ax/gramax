import { ResponseKind } from "@app/types/ResponseKind";
import { type InitCatalogStorageParams, initCatalogStorage } from "@app/utils/initCatalogStorage";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { WorkspacePermissionMiddleware } from "@core/Api/middleware/WorkspacePermissionMiddleware";
import Path from "@core/FileProvider/Path/Path";
import { configureCatalogPermission } from "@ext/security/logic/Permission/Permissions";
import { Command } from "../../types/Command";

type InitStorageParams = InitCatalogStorageParams & { articlePath?: Path };

const init: Command<InitStorageParams, string> = Command.create({
	path: "storage/init",

	middlewares: [new AuthorizeMiddleware(), new WorkspacePermissionMiddleware(configureCatalogPermission)],

	kind: ResponseKind.plain,

	async do({ ctx, catalogName, articlePath, data }) {
		const catalog = await initCatalogStorage(this._app, { ctx, catalogName, data });
		if (!catalog) return;

		const item = articlePath ? catalog.findItemByItemPath(articlePath) : undefined;
		return await catalog.getPathname(item);
	},

	params(ctx, q, body) {
		const catalogName = q.catalogName;
		const articlePath = new Path(q.articlePath);
		return { ctx, catalogName, articlePath, data: body };
	},
});

export default init;
