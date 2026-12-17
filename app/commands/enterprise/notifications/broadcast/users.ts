import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import { EnterpriseMiddleware } from "@ext/enterprise/logic/EnterpriseMiddleware";
import { requireEnterpriseApi } from "@ext/enterprise/logic/enterpriseApiFor";
import { catalogOf } from "@ext/enterprise/notifications/logic/catalogOf";
import type { SubscriberCandidate } from "@ext/enterprise/notifications/subscriptions/types";

const users: Command<{ ctx: Context; catalogName: string; query: string }, SubscriberCandidate[]> = Command.create({
	path: "enterprise/notifications/broadcast/users",

	kind: ResponseKind.json,
	middlewares: [new DesktopModeMiddleware(), new EnterpriseMiddleware()],

	async do({ ctx, catalogName, query }) {
		const { api, token } = await requireEnterpriseApi(this._app, ctx);
		const found = await catalogOf(this._app.wm.current(), ctx, catalogName);
		return found ? api.getBroadcastUsers(token, found.resourceId, query) : [];
	},

	params(ctx, q) {
		return { ctx, catalogName: q.catalogName, query: q.query ?? "" };
	},
});

export default users;
