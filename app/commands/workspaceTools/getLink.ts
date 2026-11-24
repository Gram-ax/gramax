import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { SilentMiddleware } from "@core/Api/middleware/SilentMiddleware";
import type Context from "@core/Context/Context";
import { type ToolsType, workspaceToolsServer } from "@ext/workspaceTools";
import { Command } from "../../types/Command";
import { toolsType } from "./toolsType";

const getLink: Command<{ ctx: Context; type: ToolsType; id: string }, { pathname: string } | null> = Command.create({
	path: "workspaceTools/getLink",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new SilentMiddleware()],

	async do({ ctx, type, id }) {
		return await workspaceToolsServer.getLink(this._app.wm.current(), ctx.user, type, id);
	},

	params(ctx, q) {
		return { ctx, type: toolsType(q.type), id: q.id };
	},
});

export default getLink;
