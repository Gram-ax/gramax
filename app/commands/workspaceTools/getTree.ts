import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { SilentMiddleware } from "@core/Api/middleware/SilentMiddleware";
import type Context from "@core/Context/Context";
import { type ToolsTreeNode, type ToolsType, workspaceToolsServer } from "@ext/workspaceTools";
import { Command } from "../../types/Command";
import { toolsType } from "./toolsType";

const getTree: Command<{ ctx: Context; type: ToolsType }, ToolsTreeNode[]> = Command.create({
	path: "workspaceTools/getTree",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new SilentMiddleware()],

	async do({ ctx, type }) {
		return await workspaceToolsServer.getTree(this._app.wm.current(), ctx.user, type);
	},

	params(ctx, q) {
		return { ctx, type: toolsType(q.type) };
	},
});

export default getTree;
