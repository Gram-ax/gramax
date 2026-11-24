import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { OperationPermissionMiddleware } from "@core/Api/middleware/OperationPermissionMiddleware";
import { Command } from "../../types/Command";

const cancel: Command<{ id: string }, boolean> = Command.create({
	path: "operations/cancel",
	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new OperationPermissionMiddleware()],

	do({ id }) {
		return this._app.operations.cancel(id);
	},

	params(_, q) {
		return { id: q.id };
	},
});

export default cancel;
