import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import getCatalogMergeData from "@ext/git/actions/MergeConflictHandler/logic/getCatalogMergeData";
import type MergeData from "@ext/git/actions/MergeConflictHandler/model/MergeData";
import { Command } from "../../../types/Command";

const getMergeData: Command<{ catalogName: string }, MergeData> = Command.create({
	path: "versionControl/mergeConflict/getMergeData",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware()],

	async do({ catalogName }) {
		const workspace = this._app.wm.current();
		const catalog = await workspace.getContextlessCatalog(catalogName);
		if (!catalog?.repo.storage) return;
		return getCatalogMergeData(catalog, workspace.getFileStructure());
	},

	params(ctx, q) {
		const catalogName = q.catalogName;
		return { ctx, catalogName };
	},
});

export default getMergeData;
