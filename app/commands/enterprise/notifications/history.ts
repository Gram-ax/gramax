import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import type {
	NotificationsFilters,
	NotificationsPage,
	NotificationsTab,
} from "@ext/enterprise/notifications/center/types";
import { notificationsApiFor } from "./notificationsApiFor";

const history: Command<
	{ ctx: Context; tab: NotificationsTab; cursor?: string; filters: NotificationsFilters },
	NotificationsPage
> = Command.create({
	path: "enterprise/notifications/history",

	kind: ResponseKind.json,

	async do({ ctx, tab, cursor, filters }) {
		const api = await notificationsApiFor(this._app, ctx);
		return api ? api.history(tab, cursor, filters) : { items: [], nextCursor: null };
	},

	params(ctx, q) {
		return {
			ctx,
			tab: q.tab === "unread" ? "unread" : "all",
			cursor: q.cursor || undefined,
			filters: {
				from: q.from || undefined,
				to: q.to || undefined,
				actors: q.actors?.split(","),
				catalogs: q.catalogs?.split(","),
			},
		};
	},
});

export default history;
