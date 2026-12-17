import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import {
	applyWorkspaceLfsMigration as applyCore,
	LFS_MIGRATION_COMMIT_MESSAGE,
} from "@ext/enterprise/lfs/workspaceLfsMigration";
import toMergeData from "@ext/git/actions/MergeConflictHandler/logic/toMergeData";
import MergeConflictCaller from "@ext/git/actions/MergeConflictHandler/model/MergeConflictCaller";
import type MergeData from "@ext/git/actions/MergeConflictHandler/model/MergeData";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type { RepositoryMergeConflictState } from "@ext/git/core/Repository/state/RepositoryState";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import isCatalogReadOnly from "@ext/workspace/utils/isCatalogReadOnly";

export type ApplyWorkspaceLfsMigrationResult = {
	mergeData: MergeData;
	/** With `leavePublish`: the migration's last commit, for the caller to publish. */
	publish?: { files: string[]; commitMessage: string };
};

const OK: ApplyWorkspaceLfsMigrationResult = { mergeData: { ok: true } };

const applyWorkspaceLfsMigration: Command<
	{ ctx: Context; catalogName: string; leavePublish: boolean },
	ApplyWorkspaceLfsMigrationResult
> = Command.create({
	path: "versionControl/lfs/applyWorkspaceLfsMigration",
	kind: ResponseKind.json,

	async do({ ctx, catalogName, leavePublish }) {
		const { rp, wm } = this._app;
		const workspace = wm.current();
		const catalog = await workspace.getContextlessCatalog(catalogName);

		if (!(catalog?.repo instanceof WorkdirRepository) || !catalog.repo.storage) return OK;
		if (await isCatalogReadOnly(this._app, workspace, ctx, catalog)) return OK;

		const data = rp.getSourceData<GitSourceData>(ctx, await catalog.repo.storage.getSourceName());
		if (!data) return OK;

		// Sync before migrating: the divergence was detected during an earlier sync and the user may
		// have left the dialog open for a while. Pulling now puts the service commit on top of the
		// current remote head, so the push can't be rejected and another client's `.gitattributes`
		// can't end up conflicting with ours. Conflicts from that pull abort the migration — the
		// divergence is still there, so it is re-prompted after the user resolves them.
		await catalog.repo.storage.fetch(data, false, false);
		if ((await catalog.repo.storage.getSyncCount()).pull) {
			const { conflicts } = await catalog.repo.sync({ data });
			if (conflicts.paths.length) {
				const state = await catalog.repo.getState();
				return {
					mergeData: toMergeData(
						conflicts,
						MergeConflictCaller.Sync,
						(state.inner as RepositoryMergeConflictState).data?.reverseMerge,
					),
				};
			}
		}

		const files = await applyCore(workspace, catalog, data, [], { leavePublish });
		if (!files.length) return OK;
		return {
			...OK,
			publish: { files: files.map((file) => file.value), commitMessage: LFS_MIGRATION_COMMIT_MESSAGE },
		};
	},

	params(ctx, q) {
		return { ctx, catalogName: q.catalogName, leavePublish: q.leavePublish === "true" };
	},
});

export default applyWorkspaceLfsMigration;
