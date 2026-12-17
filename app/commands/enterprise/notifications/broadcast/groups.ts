import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import { EnterpriseMiddleware } from "@ext/enterprise/logic/EnterpriseMiddleware";
import { requireEnterpriseApi } from "@ext/enterprise/logic/enterpriseApiFor";
import type { BroadcastGroup } from "@ext/enterprise/notifications/broadcast/types";
import { catalogOf } from "@ext/enterprise/notifications/logic/catalogOf";

const groups: Command<{ ctx: Context; catalogName: string; query: string }, BroadcastGroup[]> = Command.create({
	path: "enterprise/notifications/broadcast/groups",

	kind: ResponseKind.json,
	middlewares: [new DesktopModeMiddleware(), new EnterpriseMiddleware()],

	async do({ ctx, catalogName, query }) {
		const { api, token } = await requireEnterpriseApi(this._app, ctx);
		const found = await catalogOf(this._app.wm.current(), ctx, catalogName);
		return found ? api.getBroadcastGroups(token, found.resourceId, query) : [];
	},

	params(ctx, q) {
		return { ctx, catalogName: q.catalogName, query: q.query ?? "" };
	},
});

export default groups;
