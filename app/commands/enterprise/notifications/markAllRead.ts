import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { notificationsApiFor } from "./notificationsApiFor";

const markAllRead: Command<{ ctx: Context }, void> = Command.create({
	path: "enterprise/notifications/markAllRead",

	kind: ResponseKind.none,

	async do({ ctx }) {
		await (await notificationsApiFor(this._app, ctx))?.markAllRead();
	},

	params(ctx) {
		return { ctx };
	},
});

export default markAllRead;
