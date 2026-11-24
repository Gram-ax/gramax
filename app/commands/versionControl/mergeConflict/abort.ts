import resolveEveryClass, {
	type ConflictSiblings,
} from "@app/commands/versionControl/mergeConflict/logic/resolveEveryClass";
import { ResponseKind } from "@app/types/ResponseKind";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import { WorkspacePermissionMiddleware } from "@core/Api/middleware/WorkspacePermissionMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import getCatalogMergeData from "@ext/git/actions/MergeConflictHandler/logic/getCatalogMergeData";
import type MergeData from "@ext/git/actions/MergeConflictHandler/model/MergeData";
import type { RepositoryState } from "@ext/git/core/Repository/state/RepositoryState";
import { configureCatalogPermission } from "@ext/security/logic/Permission/Permissions";
import { AuthorizeMiddleware } from "../../../../core/logic/Api/middleware/AuthorizeMiddleware";
import { Command } from "../../../types/Command";

/** A replay that conflicted again leaves its markers as a conflict; staging them would record them as content. */
const withoutRearmedConflict = (paths: Path[], state: RepositoryState): Path[] => {
	if (state.value !== "stashConflict") return paths;
	const rearmed = new Set(state.data.conflictFiles.map((file) => file.path));
	return paths.filter((path) => !rearmed.has(path.value));
};

const abort: Command<{ ctx: Context; catalogName: string }, MergeData> = Command.create({
	path: "versionControl/mergeConflict/abort",

	kind: ResponseKind.json,

	middlewares: [
		new AuthorizeMiddleware(),
		new WorkspacePermissionMiddleware(configureCatalogPermission),
		new ReloadConfirmMiddleware(),
	],

	async do({ ctx, catalogName }) {
		const { rp, wm } = this._app;
		const workspace = wm.current();
		const catalog = await workspace.getCatalog(catalogName, ctx);
		if (!catalog) return;
		const storage = catalog.repo.storage;
		if (!storage) return;
		const sourceData = rp.getSourceData(ctx, await storage.getSourceName());
		const manifest = catalog.repo.conflictManifest;
		const conflicted = Object.keys((await manifest?.read())?.files ?? {}).map((path) => new Path(path));
		const state = await catalog.repo.getState();
		const restored = await state.abortMerge(sourceData);

		// Only when nothing could be put back: the articles then still hold their markers, and dropping
		// the incoming side is the closest there is to the copy the sync started from. Over a restored
		// working copy it would write what the catalog held a moment ago back over it.
		if (!restored) {
			await catalog.repo.events.emit("resolve-git-conflicts", { catalog, resolution: "mine" });
			await resolveEveryClass(this._commands as unknown as ConflictSiblings, ctx, catalog, "mine");

			// Answering a deletion only writes the decision down, and the manifest is about to go. The
			// article the catalog put back to show the dispute has to go with it, or the staging below
			// records it as a file I chose to keep.
			const records = Object.values((await manifest?.read())?.files ?? {});
			for (const record of records.filter((record) => record.deleteOnFinish)) {
				try {
					await catalog.repo.fileProvider.delete(catalog.repo.path.join(new Path(record.path)));
				} catch {
					// Already gone is the outcome this asks for; the staging below happens either way.
				}
			}
		}

		await manifest?.discardAll();
		const toStage = withoutRearmedConflict(conflicted, state.inner);
		if (toStage.length) await catalog.repo.gvc.add(toStage, true);
		catalog.repo.resetCachedStatus();
		await catalog.deref.update();
		return getCatalogMergeData(catalog.deref, workspace.getFileStructure());
	},

	params(ctx, q) {
		const catalogName = q.catalogName;
		return { ctx, catalogName };
	},
});

export default abort;
