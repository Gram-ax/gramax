import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import type { NotificationsFilterOptions } from "@ext/enterprise/notifications/center/types";
import { notificationsApiFor } from "./notificationsApiFor";

const filters: Command<{ ctx: Context }, NotificationsFilterOptions> = Command.create({
	path: "enterprise/notifications/filters",

	kind: ResponseKind.json,

	async do({ ctx }) {
		const api = await notificationsApiFor(this._app, ctx);
		return api ? api.filterOptions() : { actors: [], catalogs: [] };
	},

	params(ctx) {
		return { ctx };
	},
});

export default filters;
