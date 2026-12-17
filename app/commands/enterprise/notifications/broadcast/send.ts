import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import { EnterpriseMiddleware } from "@ext/enterprise/logic/EnterpriseMiddleware";
import { requireEnterpriseApi } from "@ext/enterprise/logic/enterpriseApiFor";
import { resolveBroadcast } from "@ext/enterprise/notifications/broadcast/resolveBroadcast";
import type { SendBroadcastRequest, SendBroadcastResult } from "@ext/enterprise/notifications/broadcast/types";
import { withBroadcastProblem } from "@ext/enterprise/notifications/broadcast/withBroadcastProblem";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";

const send: Command<{ ctx: Context; request: SendBroadcastRequest }, SendBroadcastResult> = Command.create({
	path: "enterprise/notifications/broadcast/send",

	kind: ResponseKind.json,
	middlewares: [new DesktopModeMiddleware(), new EnterpriseMiddleware()],

	async do({ ctx, request }) {
		return withBroadcastProblem(async () => {
			const { api, token } = await requireEnterpriseApi(this._app, ctx);
			const resolved = await resolveBroadcast(this._app, ctx, request);
			if (!resolved) throw new DefaultError(t("notifications.broadcast.error.unavailable"));
			return api.sendBroadcast(token, {
				...resolved.draft,
				operationId: request.operationId,
				publicationSnapshot: request.publicationSnapshot,
				confirmedRecipients: request.confirmedRecipients,
				title: request.title,
				body: request.body,
			});
		});
	},

	params(ctx, _q, body: SendBroadcastRequest) {
		return { ctx, request: body };
	},
});

export default send;
