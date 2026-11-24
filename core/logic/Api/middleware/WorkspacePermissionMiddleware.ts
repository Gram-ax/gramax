import { isServerMode } from "@app/resolveModule/env";
import type Query from "@core/Api/Query";
import type BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import t from "@ext/localization/locale/translate";
import type IPermission from "@ext/security/logic/Permission/IPermission";
import type User from "@ext/security/logic/User/User";
import type ApiRequest from "../ApiRequest";
import type ApiResponse from "../ApiResponse";
import { apiUtils } from "../apiUtils";
import Middleware from "./Middleware";
import { getQueryParam } from "./utils";

/**
 * Also admits a user holding `permission` on the registered catalog named by the query parameter `param`,
 * either on that catalog or on the whole workspace, for what `allows` lets through.
 */
export type CatalogPermissionAlternative = {
	permission: IPermission;
	param: string;
	allows?: (req: ApiRequest, catalog: BaseCatalog) => Promise<boolean>;
};

export class WorkspacePermissionMiddleware extends Middleware {
	constructor(
		private readonly _permission: IPermission,
		private readonly _orOnCatalog?: CatalogPermissionAlternative,
	) {
		super();
	}

	async Process(req: ApiRequest, res: ApiResponse): Promise<void> {
		if (!isServerMode()) return this._next.Process(req, res);

		const ctx = await this._app.contextFactory.fromNode({ req, res, query: req.query as Query });
		if (!(await this._allows(ctx.user, req)))
			return apiUtils.sendRefusal(res, t("app.error.no-permission", ctx.ui), 403);
		return this._next.Process(req, res);
	}

	private async _allows(user: User, req: ApiRequest): Promise<boolean> {
		const workspace = this._app.wm.current();
		if (user.workspacePermission.enough(workspace.path(), this._permission)) return true;
		if (!this._orOnCatalog) return false;

		const catalog = workspace.getAllCatalogs().get(getQueryParam(req.query[this._orOnCatalog.param]));
		if (!catalog) return false;
		const { permission, allows } = this._orOnCatalog;
		const permitted =
			user.workspacePermission.enough(workspace.path(), permission) ||
			user.catalogPermission.enough(catalog.name, permission);
		return permitted && (!allows || (await allows(req, catalog)));
	}
}
