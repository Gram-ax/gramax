import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import Path from "@core/FileProvider/Path/Path";
import { type DiscardUndo, discardIntoTrash, discardTarget } from "@core/Resource/discardIntoTrash";
import getPathnameAfterRemoval from "@core/utils/getPathnameAfterRemoval";
import { Command } from "../../types/Command";

const discard: Command<
	{ catalogName: string; filePaths: string[]; articlePath: Path },
	{ redirectPath: string; undo: DiscardUndo }
> = Command.create({
	path: "versionControl/discard",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ catalogName, filePaths, articlePath }) {
		const { logger, wm } = this._app;
		const workspace = wm.current();

		const catalog = await workspace.getContextlessCatalog(catalogName);
		if (!catalog) return;

		const redirectPath = articlePath.value ? await getPathnameAfterRemoval(catalog, articlePath) : "";

		const paths = filePaths.map((path) => new Path(path));
		const undo = await discardIntoTrash(discardTarget(this._app, catalog), paths, () =>
			catalog.repo.gvc.discard(paths),
		);

		logger.logTrace(
			`Discarded in catalog: ${catalog.name}. Files: "${filePaths ? `${filePaths.join('", "')}"` : "."}`,
		);

		return { redirectPath, undo };
	},

	params(_, q, body) {
		return {
			catalogName: q.catalogName,
			filePaths: body as string[],
			articlePath: new Path(q.articlePath),
		};
	},
});

export default discard;
