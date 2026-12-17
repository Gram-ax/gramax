import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { WorkspacePermissionMiddleware } from "@core/Api/middleware/WorkspacePermissionMiddleware";
import type Context from "@core/Context/Context";
import { resolveGesCloudRepositoryName } from "@ext/enterprise-cloud/logic/Catalog/resolveGesCloudRepositoryName";
import { configureCatalogPermission } from "@ext/security/logic/Permission/Permissions";
import assert from "assert";
import { Command } from "../../types/Command";

const checkCatalogRepositoryName: Command<
	{ ctx: Context; oldCatalogName: string; repositoryName: string },
	{ repositoryName: string; isRepositoryNameAlreadyExists: boolean }
> = Command.create({
	path: "enterpriseCloud/checkCatalogRepositoryName",
	kind: ResponseKind.json,
	middlewares: [new AuthorizeMiddleware(), new WorkspacePermissionMiddleware(configureCatalogPermission)],

	async do({ ctx, oldCatalogName, repositoryName }) {
		assert(oldCatalogName, "oldCatalogName is required");
		assert(repositoryName, "repositoryName is required");
		const catalog = await this._app.wm.current().getCatalog(oldCatalogName, ctx);
		assert(catalog, `Catalog not found: ${oldCatalogName}`);

		const result = await resolveGesCloudRepositoryName(this._app, ctx, catalog.name, repositoryName);
		return { repositoryName, isRepositoryNameAlreadyExists: result.taken };
	},

	params(ctx, q) {
		return {
			ctx,
			oldCatalogName: decodeURIComponent(q.oldCatalogName ?? "").trim(),
			repositoryName: decodeURIComponent(q.repositoryName ?? "").trim(),
		};
	},
});

export default checkCatalogRepositoryName;
