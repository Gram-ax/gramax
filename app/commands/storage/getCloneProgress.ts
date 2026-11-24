import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import Path from "@core/FileProvider/Path/Path";
import type { RemoteProgress } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import { Command } from "../../types/Command";

const getCloneProgress: Command<{ path: Path }, RemoteProgress> = Command.create({
	path: "storage/getCloneProgress",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware()],

	do({ path }) {
		const workspace = this._app.wm.current();
		const folder = workspace.folderOf(path.value) ?? path;
		return this._app.rp.getCloneProgress(new Path(workspace.path()).join(folder));
	},

	params(_, q, body) {
		return { path: new Path(q.path), data: body };
	},
});

export default getCloneProgress;
