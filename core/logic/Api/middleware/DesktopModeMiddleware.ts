import { isServerMode } from "@app/resolveModule/env";
import type Query from "@core/Api/Query";
import t from "@ext/localization/locale/translate";
import type ApiRequest from "../ApiRequest";
import type ApiResponse from "../ApiResponse";
import { apiUtils } from "../apiUtils";
import Middleware from "./Middleware";

export class DesktopModeMiddleware extends Middleware {
	constructor(private _api: (req: ApiRequest, res: ApiResponse) => boolean | Promise<boolean> = null) {
		super();
	}

	async Process(req: ApiRequest, res: ApiResponse): Promise<void> {
		if (this._app.conf.isReadOnly) {
			const ctx = await this._app.contextFactory.fromNode({ req, res, query: req.query as Query });
			const onPortal = isServerMode();
			const message = t(onPortal ? "app.error.not-on-portal" : "app.error.busy-cloud-upload", ctx.ui);
			const reason = onPortal
				? "Not available on the documentation portal"
				: "Not available while the catalog is being uploaded to the cloud";
			const refused = this._commandPath ? { command: this._commandPath, reason } : undefined;
			return apiUtils.sendRefusal(res, message, 403, refused);
		}
		if (!this._api) return this._next.Process(req, res);
		if (this._api(req, res)) return this._next.Process(req, res);
	}
}
