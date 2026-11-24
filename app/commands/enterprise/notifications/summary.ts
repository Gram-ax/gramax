import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import type { NotificationsSummary } from "@ext/enterprise/notifications/center/types";
import { span } from "@ext/loggers/opentelemetry";
import { notificationsApiFor } from "./notificationsApiFor";

const summary: Command<{ ctx: Context }, NotificationsSummary | null> = Command.create({
	path: "enterprise/notifications/summary",

	kind: ResponseKind.json,

	// Polled every minute: an unreachable GES must not raise an error dialog each time, the counter just stays.
	async do({ ctx }) {
		const api = await notificationsApiFor(this._app, ctx);
		if (!api) return null;
		try {
			return await api.summary();
		} catch (error) {
			span()?.addEvent("failed", { error: String(error) });
			return null;
		}
	},

	params(ctx) {
		return { ctx };
	},
});

export default summary;
