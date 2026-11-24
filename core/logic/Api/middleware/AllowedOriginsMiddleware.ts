import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import { ErrorTitle } from "@ext/publicApi/ExceptionsResponse";
import Cors from "cors";
import Middleware from "./Middleware";

type CorsArgs = Parameters<ReturnType<typeof Cors>>;

export class AllowedOriginsMiddleware extends Middleware {
	async Process(req: ApiRequest, res: ApiResponse): Promise<void> {
		const allowedOrigins = this._app.conf.allowedOrigins;
		const corsMiddleware = Cors({
			origin: (origin, callback) => {
				callback(null, !origin || (!!allowedOrigins?.length && allowedOrigins.includes(origin)));
			},
		});
		const isOriginAllowed =
			!req.headers.origin ||
			(await new Promise<boolean>((resolve) => {
				corsMiddleware(req as unknown as CorsArgs[0], res as unknown as CorsArgs[1], (err?: unknown) => {
					if (err) {
						return resolve(false);
					}
					const corsHeader = res.getHeader("Access-Control-Allow-Origin");
					resolve(!!corsHeader);
				});
			}));

		if (isOriginAllowed) {
			await this._next.Process(req, res);
		} else {
			res.statusCode = 403;
			res.setHeader("Content-Type", "application/json; charset=utf-8");
			res.setHeader("Vary", "Origin");
			res.send({
				error: ErrorTitle.Forbidden,
				message: "CORS policy violation: Origin not allowed",
			});
		}
	}
}
