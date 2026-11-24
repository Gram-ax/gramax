import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { WorkspacePermissionMiddleware } from "@core/Api/middleware/WorkspacePermissionMiddleware";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import { configureCatalogPermission } from "@ext/security/logic/Permission/Permissions";
import assert from "assert";
import { Command } from "../../types/Command";

const resetFileLock: Command<{ catalogName: string }, void> = Command.create({
	path: "storage/resetFileLock",

	middlewares: [new AuthorizeMiddleware(), new WorkspacePermissionMiddleware(configureCatalogPermission)],

	async do({ catalogName }) {
		const { wm, rp } = this._app;

		const catalog = await wm.current().getBaseCatalog(catalogName);
		assert(catalog.repo instanceof BrokenRepository);
		await catalog.repo.resetFileLock();

		const repo = await rp.getRepositoryByPath(catalog.basePath, wm.current().getFileProvider());
		catalog.setRepository(repo);
	},

	params(_ctx, query) {
		return { catalogName: query.catalogName };
	},
});

export default resetFileLock;
