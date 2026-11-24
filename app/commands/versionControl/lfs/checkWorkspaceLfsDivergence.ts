import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { getWorkspaceLfsDivergence, type WorkspaceLfsDivergence } from "@ext/enterprise/lfs/workspaceLfsMigration";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import isCatalogReadOnly from "@ext/workspace/utils/isCatalogReadOnly";

const NONE: WorkspaceLfsDivergence = { added: [], removed: [], legacyStaged: false };

export type CheckWorkspaceLfsDivergenceResult = WorkspaceLfsDivergence & { autoMigrate?: boolean };

const checkWorkspaceLfsDivergence: Command<{ ctx: Context; catalogName: string }, CheckWorkspaceLfsDivergenceResult> =
	Command.create({
		path: "versionControl/lfs/checkWorkspaceLfsDivergence",
		kind: ResponseKind.json,

		async do({ ctx, catalogName }) {
			const { rp, wm } = this._app;
			const workspace = wm.current();
			const catalog = await workspace.getContextlessCatalog(catalogName);

			if (!(catalog?.repo instanceof WorkdirRepository) || !catalog.repo.storage) return NONE;
			if (await isCatalogReadOnly(this._app, workspace, ctx, catalog)) return NONE;

			const data = rp.getSourceData(ctx, await catalog.repo.storage.getSourceName());
			if (!data) return NONE;

			const divergence = await getWorkspaceLfsDivergence(workspace, catalog);
			const cloudConfig = await this._app.enterpriseCloudManager.getConfig();
			const autoMigrate = Boolean(cloudConfig.url && cloudConfig.enabled);
			return { ...divergence, autoMigrate };
		},

		params(ctx, q) {
			return { ctx, catalogName: q.catalogName };
		},
	});

export default checkWorkspaceLfsDivergence;
