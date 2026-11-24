import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import { WorkspacePermissionMiddleware } from "@core/Api/middleware/WorkspacePermissionMiddleware";
import type Context from "@core/Context/Context";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import { configureCatalogPermission } from "@ext/security/logic/Permission/Permissions";
import cloneSubject from "@ext/storage/logic/cloneSubject";
import isGitSourceType from "@ext/storage/logic/SourceDataProvider/logic/isGitSourceType";
import type StorageData from "@ext/storage/models/StorageData";
import assert from "assert";
import { Command } from "../../types/Command";

const startRecover: Command<
	{
		ctx: Context;
		catalogName: string;
	},
	{ started: boolean }
> = Command.create({
	path: "storage/startRecover",

	kind: ResponseKind.json,

	middlewares: [
		new AuthorizeMiddleware(),
		new WorkspacePermissionMiddleware(configureCatalogPermission),
		new ReloadConfirmMiddleware(),
	],

	async do({ ctx, catalogName }) {
		const workspace = await this._app.wm.currentOrDefault();
		const { rp } = this._app;

		const catalog = await workspace.getBaseCatalog(catalogName);

		assert(catalog, `catalog ${catalogName} doesn't exist`);

		let storageData: StorageData;
		try {
			const sourceName = await catalog.repo.storage.getSourceName();
			const sourceData = rp.getSourceData(ctx, sourceName);
			storageData = await catalog.repo.storage.getStorageData(sourceData);
		} catch (e) {
			console.error(`failed to get storage data of broken repository`, catalogName, e);
			return { started: false };
		}

		assert(storageData, "StorageData is required");
		assert(
			isGitSourceType(storageData?.source?.sourceType),
			`storageData.source.sourceType must be SourceType.git; got ${storageData?.source?.sourceType}`,
		);
		assert(catalog.repo instanceof BrokenRepository, "catalog.repo must be an instance of BrokenRepository");

		const subject = cloneSubject(workspace.path(), catalogName);
		if (rp.findGoingClone(subject)) return { started: true };

		void rp.recover(catalog.repo, subject, storageData, async () => {
			const recovered = catalog.upgrade("catalog");
			if (recovered) {
				recovered.setRepository(await rp.getRepositoryByPath(recovered.basePath, workspace.getFileProvider()));
				await recovered.update();
			} else {
				await workspace.addCatalog(await workspace.getFileStructure().getCatalogByPath(catalog.basePath));
			}
			return false;
		});

		return { started: true };
	},

	params(ctx, q) {
		return {
			ctx,
			catalogName: q.catalogName,
		};
	},
});

export default startRecover;
