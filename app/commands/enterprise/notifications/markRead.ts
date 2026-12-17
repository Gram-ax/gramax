import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { EnterpriseMiddleware } from "@ext/enterprise/logic/EnterpriseMiddleware";
import { requireEnterpriseApi } from "@ext/enterprise/logic/enterpriseApiFor";

const markRead: Command<{ ctx: Context; ids: number[]; read: boolean }, void> = Command.create({
	path: "enterprise/notifications/markRead",

	kind: ResponseKind.none,
	middlewares: [new EnterpriseMiddleware()],

	async do({ ctx, ids, read }) {
		const { api, token } = await requireEnterpriseApi(this._app, ctx);
		await api.markNotificationsRead(token, ids, read);
	},

	params(ctx, _q, body: { ids: number[]; read: boolean }) {
		return { ctx, ids: body.ids, read: body.read };
	},
});

export default markRead;
