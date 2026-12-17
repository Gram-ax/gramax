import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import { EnterpriseMiddleware } from "@ext/enterprise/logic/EnterpriseMiddleware";
import { requireEnterpriseApi } from "@ext/enterprise/logic/enterpriseApiFor";
import type {
	databaseNotConfigured,
	PersonalSubscriptionChannels,
	SubscriptionChannelChange,
} from "@ext/enterprise/notifications/subscriptions/types";

const channels: Command<
	{ ctx: Context; save: boolean; change?: SubscriptionChannelChange },
	PersonalSubscriptionChannels | { reason: typeof databaseNotConfigured } | boolean | null
> = Command.create({
	path: "enterprise/notifications/channels",
	kind: ResponseKind.json,
	middlewares: [new DesktopModeMiddleware(), new EnterpriseMiddleware()],
	async do({ ctx, save, change }) {
		const { api, token } = await requireEnterpriseApi(this._app, ctx);
		if (!save) return api.getPersonalChannels(token).catch((error) => api.subscriptionSettingsLoadFailure(error));
		await api.setPersonalChannel(token, change);
		return true;
	},
	params(ctx, query, body) {
		return { ctx, save: query.operation === "save", change: body as SubscriptionChannelChange };
	},
});

export default channels;
