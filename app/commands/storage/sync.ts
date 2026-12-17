import { ResponseKind } from "@app/types/ResponseKind";
import { NetworkConnectMiddleware } from "@core/Api/middleware/NetworkConnectMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import { WorkspacePermissionMiddleware } from "@core/Api/middleware/WorkspacePermissionMiddleware";
import { withoutPulls } from "@core/AutoPull/PullDebounce";
import BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import stateMergeData from "@ext/git/actions/MergeConflictHandler/logic/stateMergeData";
import toMergeData from "@ext/git/actions/MergeConflictHandler/logic/toMergeData";
import MergeConflictCaller from "@ext/git/actions/MergeConflictHandler/model/MergeConflictCaller";
import type ClientSyncResult from "@ext/git/core/model/ClientSyncResult";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type { RepositoryMergeConflictState } from "@ext/git/core/Repository/state/RepositoryState";
import { configureCatalogPermission, configureWorkspacePermission } from "@ext/security/logic/Permission/Permissions";
import { AuthorizeMiddleware } from "../../../core/logic/Api/middleware/AuthorizeMiddleware";
import type Context from "../../../core/logic/Context/Context";
import { Command } from "../../types/Command";

const sync: Command<{ ctx: Context; catalogName: string }, ClientSyncResult> = Command.create({
	path: "storage/sync",

	kind: ResponseKind.json,

	middlewares: [
		new NetworkConnectMiddleware(),
		new AuthorizeMiddleware(),
		new WorkspacePermissionMiddleware(configureWorkspacePermission, {
			permission: configureCatalogPermission,
			param: "catalogName",
		}),
		new ReloadConfirmMiddleware(),
	],

	async do({ ctx, catalogName }) {
		const { wm, rp, logger } = this._app;
		const workspace = wm.current();

		const catalog = await workspace.getContextlessCatalog(catalogName);
		if (!catalog) return;

		const repo = catalog.repo;
		const storage = repo.storage;
		if (!storage) return;

		const syncCatalog = async (): Promise<ClientSyncResult> => {
			// Must stay above the sync count: an interrupted merge or stash has nothing to fetch or push,
			// so the count answers with a clean sync for a catalog that is anything but.
			const interrupted = await stateMergeData(repo, workspace.getFileStructure());
			if (interrupted && !interrupted.ok) {
				const version = (await repo.gvc.getCurrentVersion()).toString();
				return { mergeData: interrupted, isVersionChanged: false, before: version, after: version };
			}

			const sourceData = rp.getSourceData<GitSourceData>(ctx, await storage.getSourceName());
			// Before the count: a sync with nothing to pull still has to finish the decisions the last one left.
			await repo.events.emit("before-git-change", { repo, sourceData });

			// The sync count covers only the current branch; bare version branches move in repo.sync alone.
			if (!repo.isBare) {
				await withoutPulls(catalog.name, () => storage.fetch(sourceData, false, false));

				const syncCount = await storage.getSyncCount();
				if (!syncCount.pull && !syncCount.push) {
					const version = (await repo.gvc.getCurrentVersion()).toString();
					return { mergeData: { ok: true }, isVersionChanged: false, before: version, after: version };
				}
			}

			const currentBranchName = await repo.gvc.getCurrentBranchName();
			const mrBefore = await repo.mergeRequests.findBySource(currentBranchName);

			const { conflicts, isVersionChanged, before, after } = await repo.sync({
				data: sourceData,
				onPull: () => logger.logTrace(`Pulled in catalog "${catalogName}".`),
				onPush: () => logger.logTrace(`Pushed in catalog "${catalogName}".`),
			});

			await repo.mergeRequests.afterSync(mrBefore, sourceData);

			const state = await repo.getState();
			const mergeData = toMergeData(
				conflicts,
				MergeConflictCaller.Sync,
				(state.inner as RepositoryMergeConflictState).data?.reverseMerge,
			);

			return { mergeData, isVersionChanged, before: before.toString(), after: after.toString() };
		};

		if (!repo.isBare) return syncCatalog();

		const { name } = BaseCatalog.parseName(catalog.name);
		return withoutPulls(name, async () => {
			if (wm.current() !== workspace) return;
			const current = await workspace.getContextlessCatalog(name);
			// Removal and replacement also take this lock. Validate the repository and storage the
			// request was for before reading credentials or changing any refs.
			if (current?.repo !== repo || current.repo.storage !== storage) return;
			return syncCatalog();
		});
	},

	params(ctx, q) {
		return { ctx, catalogName: q.catalogName?.split("/")[0] };
	},
});

export default sync;
