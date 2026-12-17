import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import { apiUtils } from "@core/Api/apiUtils";
import Middleware from "@core/Api/middleware/Middleware";
import type Query from "@core/Api/Query";
import { enterpriseApiFor } from "./enterpriseApiFor";

export class EnterpriseMiddleware extends Middleware {
	async Process(req: ApiRequest, res: ApiResponse): Promise<void> {
		const ctx = await this._app.contextFactory.fromNode({ req, res, query: req.query as Query });
		const ges = await enterpriseApiFor(this._app, ctx);
		if (!ges) {
			const refused = this._commandPath
				? { command: this._commandPath, reason: "Enterprise server is not configured" }
				: undefined;
			return apiUtils.sendRefusal(res, "Enterprise server is not configured", 403, refused);
		}
		return this._next.Process(req, res);
	}
}
