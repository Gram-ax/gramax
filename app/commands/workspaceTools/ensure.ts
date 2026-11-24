import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { SilentMiddleware } from "@core/Api/middleware/SilentMiddleware";
import type Context from "@core/Context/Context";
import { type WorkspaceToolsState, workspaceToolsServer } from "@ext/workspaceTools";
import { Command } from "../../types/Command";

const ensure: Command<{ ctx: Context }, WorkspaceToolsState> = Command.create({
	path: "workspaceTools/ensure",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new SilentMiddleware()],

	async do({ ctx }) {
		const { wm, rp } = this._app;
		return await workspaceToolsServer.ensure(wm.current(), rp, ctx);
	},

	params(ctx) {
		return { ctx };
	},
});

export default ensure;
