import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import Path from "@core/FileProvider/Path/Path";
import type { GitStatus } from "@ext/git/core/GitWatcher/model/GitStatus";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { Command } from "../../types/Command";

const fileStatus: Command<{ catalogName: string; articlePath: Path }, GitStatus> = Command.create({
	path: "versionControl/fileStatus",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware()],

	async do({ catalogName, articlePath }) {
		if (!articlePath.value) return;
		const workspace = this._app.wm.current();
		const catalog = await workspace.getContextlessCatalog(catalogName);
		if (!catalog?.repo?.gvc) return;
		if (catalog.repo.isBare) return { path: articlePath, status: FileStatus.current };
		try {
			const relativeRepPath = catalog.getRepositoryRelativePath(articlePath);
			return await catalog.repo.gvc.getFileStatus(relativeRepPath);
		} catch {
			return null;
		}
	},

	params(ctx, q) {
		return { ctx, catalogName: q.catalogName, articlePath: new Path(q.articlePath) };
	},
});

export default fileStatus;
