import { isServerMode } from "@app/resolveModule/env";
import type Query from "@core/Api/Query";
import { resolvePortalProps } from "@core/FileStructue/Catalog/portalProps";
import t from "@ext/localization/locale/translate";
import SecurityRules from "@ext/security/logic/SecurityRules";
import type ApiRequest from "../ApiRequest";
import type ApiResponse from "../ApiResponse";
import { apiUtils } from "../apiUtils";
import { namedCatalogs } from "./CatalogReadMiddleware";
import Middleware from "./Middleware";

export class DownloadMiddleware extends Middleware {
	async Process(req: ApiRequest, res: ApiResponse): Promise<void> {
		if (!isServerMode()) return this._next.Process(req, res);

		const switchedOff = namedCatalogs(this._app, req).filter(
			({ props }) => !resolvePortalProps(props.portal).download,
		);
		if (!switchedOff.length) return this._next.Process(req, res);

		const ctx = await this._app.contextFactory.fromNode({ req, res, query: req.query as Query });
		// A catalog its user may not read is left to `CatalogReadMiddleware`, which runs later: refusing it here
		// would tell an outsider that the catalog exists and has its downloads off.
		const forbidden = switchedOff.some((catalog) =>
			SecurityRules.canReadCatalog(ctx.user, catalog.perms, catalog.name),
		);
		if (!forbidden) return this._next.Process(req, res);

		return apiUtils.sendRefusal(res, t("app.error.download-forbidden", ctx.ui), 403, {
			command: this._commandPath,
			reason: "Downloads are switched off for this catalog",
		});
	}
}
