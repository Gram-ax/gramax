import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import type Context from "@core/Context/Context";
import { type ReloadResult, workspaceToolsServer } from "@ext/workspaceTools";
import { Command } from "../../types/Command";

const reload: Command<{ ctx: Context; confirmed?: string }, ReloadResult> = Command.create({
	path: "workspaceTools/reload",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware()],

	async do({ ctx, confirmed }) {
		const { wm, rp, conf } = this._app;
		if (conf.isReadOnly && !workspaceToolsServer.canReloadTools(wm.current(), ctx.user))
			throw new Error("Only a workspace administrator can reload the workspace tools in a read-only app");
		return await workspaceToolsServer.reload(wm.current(), rp, ctx, confirmed, conf.isReadOnly);
	},

	params(ctx, q) {
		return { ctx, confirmed: q.confirmed || undefined };
	},
});

export default reload;
