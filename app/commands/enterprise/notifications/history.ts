import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { EnterpriseMiddleware } from "@ext/enterprise/logic/EnterpriseMiddleware";
import { requireEnterpriseApi } from "@ext/enterprise/logic/enterpriseApiFor";
import type { HistoryTab, NotificationsFilters, NotificationsPage } from "@ext/enterprise/notifications/center/types";

const TABS: ReadonlySet<string> = new Set<HistoryTab>([
	"unread",
	"all",
	"action",
	"reminders",
	"arrivals",
	"deliveries",
]);

const history: Command<
	{ ctx: Context; tab: HistoryTab; id?: string; cursor?: string; filters: NotificationsFilters },
	NotificationsPage
> = Command.create({
	path: "enterprise/notifications/history",

	kind: ResponseKind.json,
	middlewares: [new EnterpriseMiddleware()],

	async do({ ctx, tab, id, cursor, filters }) {
		const { api, token } = await requireEnterpriseApi(this._app, ctx);
		return api.getNotificationsHistory(token, tab, cursor, filters, id);
	},

	params(ctx, q) {
		return {
			ctx,
			tab: TABS.has(q.tab) ? (q.tab as HistoryTab) : "all",
			cursor: q.cursor || undefined,
			id: q.id || undefined,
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
