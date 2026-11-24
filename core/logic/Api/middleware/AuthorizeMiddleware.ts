import { getExecutingEnvironment } from "@app/resolveModule/env";
import type Query from "@core/Api/Query";
import t from "@ext/localization/locale/translate";
import type ApiRequest from "../ApiRequest";
import type ApiResponse from "../ApiResponse";
import { apiUtils } from "../apiUtils";
import Middleware from "./Middleware";

export class AuthorizeMiddleware extends Middleware {
	async Process(req: ApiRequest, res: ApiResponse): Promise<void> {
		const isWeb = getExecutingEnvironment() === "web";
		const isDesktop = getExecutingEnvironment() === "tauri";

		if (isWeb || isDesktop) return this._next.Process(req, res);

		const query = req.query as Query;
		const ctx = await this._app.contextFactory.fromNode({ req, res, query });
		if (!ctx.user.isLogged) return apiUtils.sendRefusal(res, t("app.error.sign-in-required", ctx.ui), 401);
		return this._next.Process(req, res);
	}
}
