import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { LFS_FILTER_ATTR, resolveLfsExclude } from "@core/GitLfs/logic/autoLfsAttachments";
import { collectCatalogAutoLfsPatterns } from "@core/GitLfs/logic/collectCatalogAutoLfsPatterns";
import { getLfsDivergence, getLfsMigrationStats, type LfsDivergence } from "@core/GitLfs/logic/lfsMigration";
import { workspaceLfsPolicy } from "@core/GitLfs/logic/workspaceManagedLfs";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import isCatalogReadOnly from "@ext/workspace/utils/isCatalogReadOnly";

export type AttachmentsMigrationStats = {
	fileCount: number;
	totalSize: number;
	added: string[];
	/** `.gitattributes` before and after the enable, for the dialog to show as a diff. */
	fileDiff?: LfsDivergence["fileDiff"];
};

const NONE: AttachmentsMigrationStats = { fileCount: 0, totalSize: 0, added: [] };

const getAttachmentsMigrationStats: Command<
	{ ctx: Context; catalogName: string; exclude?: string[] },
	AttachmentsMigrationStats
> = Command.create({
	path: "versionControl/lfs/getAttachmentsMigrationStats",
	kind: ResponseKind.json,

	async do({ ctx, catalogName, exclude }) {
		const { rp, wm } = this._app;
		const workspace = wm.current();
		const catalog = await workspace.getContextlessCatalog(catalogName);

		if (!(catalog?.repo instanceof WorkdirRepository) || !catalog.repo.storage) return NONE;
		if (await isCatalogReadOnly(this._app, workspace, ctx, catalog)) return NONE;
		if (!rp.getSourceData(ctx, await catalog.repo.storage.getSourceName())) return NONE;

		// The numbers shown here have to be the ones the enable will act on, so both resolve alike.
		const effectiveExclude = resolveLfsExclude(exclude, catalog.props.lfs, await workspaceLfsPolicy(workspace));
		const added = await collectCatalogAutoLfsPatterns(this._app, ctx, catalog, effectiveExclude);
		if (!added.length) return NONE;

		const existing = (await catalog.repo.attributes(catalog.getRootCategoryPath())).findPatternsByAttr(
			LFS_FILTER_ATTR,
		);
		const target = [...existing, ...added];
		const stats = await getLfsMigrationStats(workspace, catalog, target);
		// The same preview the sync flow draws: the engine serializes both sides of `setAttrMany`.
		const { fileDiff } = await getLfsDivergence(workspace, catalog, target);
		return { ...stats, added, fileDiff };
	},

	params(ctx, q, body) {
		// Left undefined on purpose when the caller sent nothing: `resolveLfsExclude` distinguishes
		// "absent" from an explicit empty list.
		return { ctx, catalogName: q.catalogName, exclude: (body as { exclude?: string[] })?.exclude };
	},
});

export default getAttachmentsMigrationStats;
