import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import { EnterpriseMiddleware } from "@ext/enterprise/logic/EnterpriseMiddleware";
import { requireEnterpriseApi } from "@ext/enterprise/logic/enterpriseApiFor";
import type { BroadcastStatus } from "@ext/enterprise/notifications/broadcast/types";
import { catalogOf } from "@ext/enterprise/notifications/logic/catalogOf";

const status: Command<{ ctx: Context; catalogName: string; operationId: string }, BroadcastStatus | null> =
	Command.create({
		path: "enterprise/notifications/broadcast/status",

		kind: ResponseKind.json,
		middlewares: [new DesktopModeMiddleware(), new EnterpriseMiddleware()],

		async do({ ctx, catalogName, operationId }) {
			const { api, token } = await requireEnterpriseApi(this._app, ctx);
			const found = await catalogOf(this._app.wm.current(), ctx, catalogName);
			return found ? api.getBroadcastStatus(token, found.resourceId, operationId) : null;
		},

		params(ctx, q) {
			return { ctx, catalogName: q.catalogName, operationId: q.operationId };
		},
	});

export default status;
