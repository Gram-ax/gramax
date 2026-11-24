import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { SilentMiddleware } from "@core/Api/middleware/SilentMiddleware";
import type Context from "@core/Context/Context";
import { type WorkspaceToolsState, workspaceToolsServer } from "@ext/workspaceTools";
import { Command } from "../../types/Command";

const getState: Command<{ ctx: Context }, WorkspaceToolsState> = Command.create({
	path: "workspaceTools/getState",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new SilentMiddleware()],

	async do({ ctx }) {
		return await workspaceToolsServer.getState(this._app.wm.current(), ctx.user);
	},

	params(ctx) {
		return { ctx };
	},
});

export default getState;
