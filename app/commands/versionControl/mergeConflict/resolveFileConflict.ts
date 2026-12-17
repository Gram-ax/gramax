import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { NetworkConnectMiddleware } from "@core/Api/middleware/NetworkConnectMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import itemAtItemPath from "@ext/articleProvider/logic/itemAtItemPath";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { TreeReadScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import readConflictSnapshotBytes from "@ext/git/core/GitConflict/logic/readConflictSnapshotBytes";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import t from "@ext/localization/locale/translate";

export type ConflictFileSideChoice = "mine" | "incoming";

// The watcher is paused for this command, so nothing else drops the copy the article keeps in memory.
const reloadWrittenArticle = async (catalog: ContextualCatalog, path: string) => {
	const item = await itemAtItemPath<Article>(catalog, catalog.getItemRefPath(new Path(path)));
	if (item?.type === ItemType.article || item?.type === ItemType.category) await item.reloadFromDisk(catalog.deref);
};

const resolveFileConflict: Command<
	{ ctx: Context; catalogName: string; path: string; side: ConflictFileSideChoice },
	void
> = Command.create({
	path: "versionControl/mergeConflict/resolveFileConflict",

	kind: ResponseKind.none,

	// Answering the last file ends the merge, which commits and pushes: offline that fails after the
	// commit has already landed, with the state still naming a file that is no longer conflicted.
	middlewares: [new NetworkConnectMiddleware(), new AuthorizeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ ctx, catalogName, path, side }) {
		const { rp, wm } = this._app;
		const workspace = wm.current();
		const fp = workspace.getFileProvider();
		const catalog = await workspace.getCatalog(catalogName, ctx);
		const manifest = catalog?.repo?.conflictManifest;
		const storage = catalog?.repo.storage;
		if (!catalog || !manifest || !storage) return;

		const stateProvider = await catalog.repo.getState();
		const state = stateProvider.inner;
		if (state.value !== "mergeConflict" && state.value !== "stashConflict") return;

		const conflict = state.data.conflictFiles.find((file) => file.path === path);
		if (!conflict) return;

		const sourceData = rp.getSourceData(ctx, await storage.getSourceName());
		const chosen = side === "mine" ? conflict.mineFallback : conflict.incoming;
		const target = catalog.repo.path.join(new Path(path));
		if (chosen) {
			let snapshot = await readConflictSnapshotBytes({
				fp,
				manifest,
				repoPath: catalog.repo.path,
				side: chosen,
			});
			if (!snapshot) throw new Error(`Cannot resolve conflict for ${conflict.path}: frozen snapshot unavailable`);
			if (snapshot.lfsMissing) {
				let chosenScope: TreeReadScope | undefined;
				if (side === "incoming") {
					chosenScope = conflict.incomingCommit?.oid ? { commit: conflict.incomingCommit.oid } : undefined;
				} else if (state.value === "stashConflict") {
					chosenScope = state.data.stashHash ? { commit: state.data.stashHash } : undefined;
				} else {
					const headOid = (await catalog.repo.gvc.getHeadCommit?.())?.toString();
					chosenScope = headOid ? { commit: headOid } : undefined;
				}
				if (chosenScope && sourceData && catalog.repo.gvc.pullLfsObjects) {
					await catalog.repo.gvc.pullLfsObjects(
						sourceData as unknown as GitSourceData,
						[new Path(chosen.path)],
						false,
						chosenScope,
					);
					snapshot = await readConflictSnapshotBytes({
						fp,
						manifest,
						repoPath: catalog.repo.path,
						side: chosen,
					});
					if (!snapshot) {
						throw new Error(`Cannot resolve conflict for ${conflict.path}: frozen snapshot unavailable`);
					}
				}
				if (snapshot.lfsMissing) {
					throw new DefaultError(t("diff.conflict.lfs-unavailable"), undefined, {
						messageTemplate: { key: "diff.conflict.lfs-unavailable" },
					});
				}
			}
			await fp.write(target, snapshot.bytes);
			await reloadWrittenArticle(catalog, path);
		} else if (await fp.exists(target)) await fp.delete(target);
		// Forced: a plain add skips the very path git holds unmerged, leaving the file conflicted.
		await catalog.repo.gvc.add([new Path(path)], true);

		const left = state.data.conflictFiles.filter((file) => file.path !== path);
		if (left.length) {
			await stateProvider.saveState(
				state.value === "mergeConflict"
					? { ...state, data: { ...state.data, conflictFiles: left } }
					: { ...state, data: { ...state.data, conflictFiles: left } },
			);
		} else await stateProvider.resolveMerge([], sourceData);
	},

	params(ctx, q) {
		return { catalogName: q.catalogName, ctx, path: q.path, side: q.side as ConflictFileSideChoice };
	},
});

export default resolveFileConflict;
