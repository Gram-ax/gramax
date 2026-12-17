import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import { EnterpriseMiddleware } from "@ext/enterprise/logic/EnterpriseMiddleware";
import { requireEnterpriseApi } from "@ext/enterprise/logic/enterpriseApiFor";
import { resolveBroadcast } from "@ext/enterprise/notifications/broadcast/resolveBroadcast";
import type {
	BroadcastPreviewResult,
	BroadcastProblem,
	BroadcastRequest,
} from "@ext/enterprise/notifications/broadcast/types";
import { withBroadcastProblem } from "@ext/enterprise/notifications/broadcast/withBroadcastProblem";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";

const preview: Command<{ ctx: Context; request: BroadcastRequest }, BroadcastPreviewResult | BroadcastProblem | null> =
	Command.create({
		path: "enterprise/notifications/broadcast/preview",

		kind: ResponseKind.json,
		middlewares: [new DesktopModeMiddleware(), new EnterpriseMiddleware()],

		async do({ ctx, request }) {
			return withBroadcastProblem(async () => {
				const { api, token } = await requireEnterpriseApi(this._app, ctx);
				const resolved = await resolveBroadcast(this._app, ctx, request);
				if (!resolved) throw new DefaultError(t("notifications.broadcast.error.unavailable"));
				const { draft, refPaths } = resolved;
				const preview = await api.previewBroadcast(token, draft);
				const result: BroadcastPreviewResult = {
					...preview,
					unpublished: [],
					changed: [],
					articleWarnings: {},
				};
				for (const { path, title } of draft.articles) {
					const warning = preview.articleWarnings?.[path];
					if (!warning) continue;
					result[warning].push(title);
					result.articleWarnings[refPaths.get(path)] = warning;
				}
				return result;
			});
		},

		params(ctx, _q, body: BroadcastRequest) {
			return { ctx, request: body };
		},
	});

export default preview;
