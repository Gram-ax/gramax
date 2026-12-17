import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { WorkspacePermissionMiddleware } from "@core/Api/middleware/WorkspacePermissionMiddleware";
import type Context from "@core/Context/Context";
import { resolveGesCloudRepositoryName } from "@ext/enterprise-cloud/logic/Catalog/resolveGesCloudRepositoryName";
import {
	INIT_NEW_CATALOG_REPOSITORY_ALREADY_EXISTS,
	type PrepareNewCatalogResult,
} from "@ext/enterpriseCommon/logic/Catalog/InitNewCatalogResult";
import { validateNewCatalog } from "@ext/enterpriseCommon/logic/Catalog/publishNewCatalog";
import { configureCatalogPermission } from "@ext/security/logic/Permission/Permissions";
import assert from "assert";
import { Command } from "../../types/Command";

const prepareNewCatalog: Command<
	{ ctx: Context; oldCatalogName: string; newCatalogTitle: string; newRepositoryName: string },
	PrepareNewCatalogResult
> = Command.create({
	path: "enterpriseCloud/prepareNewCatalog",

	middlewares: [new AuthorizeMiddleware(), new WorkspacePermissionMiddleware(configureCatalogPermission)],

	kind: ResponseKind.json,

	async do({ ctx, oldCatalogName, newCatalogTitle, newRepositoryName }) {
		if (!oldCatalogName) throw new Error("oldCatalogName is required");
		if (!newRepositoryName) throw new Error("newRepositoryName is required");

		const workspace = this._app.wm.current();
		const catalog = await workspace.getCatalog(oldCatalogName, ctx);
		assert(catalog, `Catalog not found: ${oldCatalogName}`);

		const result = await resolveGesCloudRepositoryName(this._app, ctx, oldCatalogName, newRepositoryName);
		if (result.taken === true) return { success: false, errorCode: INIT_NEW_CATALOG_REPOSITORY_ALREADY_EXISTS };

		return validateNewCatalog({
			app: this._app,
			ctx,
			oldCatalogName,
			newCatalogTitle,
			data: { name: newRepositoryName, group: result.group },
		});
	},

	params(ctx, q) {
		return {
			ctx,
			oldCatalogName: decodeURIComponent(q.oldCatalogName ?? "").trim(),
			newCatalogTitle: decodeURIComponent(q.newCatalogTitle ?? "").trim(),
			newRepositoryName: decodeURIComponent(q.newRepositoryName ?? "").trim(),
		};
	},
});

export default prepareNewCatalog;
