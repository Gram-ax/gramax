import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { notificationsApiFor } from "./notificationsApiFor";

const markRead: Command<{ ctx: Context; ids: number[]; read: boolean }, void> = Command.create({
	path: "enterprise/notifications/markRead",

	kind: ResponseKind.none,

	async do({ ctx, ids, read }) {
		await (await notificationsApiFor(this._app, ctx))?.markRead(ids, read);
	},

	params(ctx, _q, body: { ids: number[]; read: boolean }) {
		return { ctx, ids: body.ids, read: body.read };
	},
});

export default markRead;
