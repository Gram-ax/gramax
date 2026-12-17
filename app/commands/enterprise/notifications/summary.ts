import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { EnterpriseMiddleware } from "@ext/enterprise/logic/EnterpriseMiddleware";
import { requireEnterpriseApi } from "@ext/enterprise/logic/enterpriseApiFor";
import type { NotificationsSummary } from "@ext/enterprise/notifications/center/types";
import { span } from "@ext/loggers/opentelemetry";

const summary: Command<{ ctx: Context }, NotificationsSummary | null> = Command.create({
	path: "enterprise/notifications/summary",

	kind: ResponseKind.json,
	middlewares: [new EnterpriseMiddleware()],

	// Polled every minute: an unreachable GES must not raise an error dialog each time, the counter just stays.
	async do({ ctx }) {
		const { api, token } = await requireEnterpriseApi(this._app, ctx);
		try {
			return await api.getNotificationsSummary(token);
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
