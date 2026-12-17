import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import { broadcastBranchOf } from "@ext/enterprise/notifications/broadcast/broadcastBranchOf";
import type { BroadcastAvailability } from "@ext/enterprise/notifications/broadcast/types";
import { catalogOf } from "@ext/enterprise/notifications/logic/catalogOf";

const availability: Command<{ ctx: Context; catalogName: string }, BroadcastAvailability> = Command.create({
	path: "enterprise/notifications/broadcast/availability",
	kind: ResponseKind.json,
	middlewares: [new DesktopModeMiddleware()],
	async do({ ctx, catalogName }) {
		const found = await catalogOf(this._app.wm.current(), ctx, catalogName);
		return found ? broadcastBranchOf(this._app, ctx, found.catalog, found.resourceId) : { status: "unavailable" };
	},
	params(ctx, query) {
		return { ctx, catalogName: query.catalogName };
	},
});

export default availability;
