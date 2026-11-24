import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import type Context from "@core/Context/Context";
import type { HealthcheckResult } from "@ext/healthcheck/logic/errorCheckLevels";
import runHealthcheck from "@ext/healthcheck/logic/runHealthcheck";
import { Command } from "../../types/Command";

const healthcheck: Command<{ ctx: Context; catalogName: string; filePaths?: string[] }, HealthcheckResult> =
	Command.create({
		path: "healthcheck",

		kind: ResponseKind.json,

		middlewares: [new AuthorizeMiddleware()],

		async do({ ctx, catalogName, filePaths }) {
			const catalog = await this._app.wm.current().getCatalog(catalogName, ctx);
			if (!catalog) return;
			return await runHealthcheck(this._app, ctx, catalog, filePaths);
		},

		params(ctx, q, body) {
			const { filePaths } = (body ?? {}) as { filePaths?: string[] };
			return { ctx, catalogName: q.catalogName, filePaths };
		},
	});

export default healthcheck;
