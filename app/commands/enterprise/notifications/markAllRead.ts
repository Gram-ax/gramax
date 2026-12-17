import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { EnterpriseMiddleware } from "@ext/enterprise/logic/EnterpriseMiddleware";
import { requireEnterpriseApi } from "@ext/enterprise/logic/enterpriseApiFor";

const markAllRead: Command<{ ctx: Context }, void> = Command.create({
	path: "enterprise/notifications/markAllRead",

	kind: ResponseKind.none,
	middlewares: [new EnterpriseMiddleware()],

	async do({ ctx }) {
		const { api, token } = await requireEnterpriseApi(this._app, ctx);
		await api.markAllNotificationsRead(token);
	},

	params(ctx) {
		return { ctx };
	},
});

export default markAllRead;
