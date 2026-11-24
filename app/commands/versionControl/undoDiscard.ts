import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import { type DiscardUndo, discardTarget, undoDiscard as undo } from "@core/Resource/discardIntoTrash";
import { Command } from "../../types/Command";

const undoDiscard: Command<{ catalogName: string; discarded: DiscardUndo }, void> = Command.create({
	path: "versionControl/undoDiscard",

	kind: ResponseKind.none,

	middlewares: [new AuthorizeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ catalogName, discarded }) {
		const { wm } = this._app;
		const workspace = wm.current();
		const catalog = await workspace.getContextlessCatalog(catalogName);
		if (!catalog) return;

		await undo(discardTarget(this._app, catalog), discarded);
		// Written past git and the catalog: both must see the files again.
		catalog.repo.gvc.resetCachedStatus();
		await workspace.refreshCatalog(catalogName);
	},

	params(_, q, body: DiscardUndo) {
		return { catalogName: q.catalogName, discarded: body };
	},
});

export default undoDiscard;
