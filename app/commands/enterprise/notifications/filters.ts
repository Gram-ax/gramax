import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { EnterpriseMiddleware } from "@ext/enterprise/logic/EnterpriseMiddleware";
import { requireEnterpriseApi } from "@ext/enterprise/logic/enterpriseApiFor";
import type { NotificationsFilterOptions } from "@ext/enterprise/notifications/center/types";

const filters: Command<{ ctx: Context }, NotificationsFilterOptions> = Command.create({
	path: "enterprise/notifications/filters",

	kind: ResponseKind.json,
	middlewares: [new EnterpriseMiddleware()],

	async do({ ctx }) {
		const { api, token } = await requireEnterpriseApi(this._app, ctx);
		return api.getNotificationFilterOptions(token);
	},

	params(ctx) {
		return { ctx };
	},
});

export default filters;
