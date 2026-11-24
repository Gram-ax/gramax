import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { WorkspacePermissionMiddleware } from "@core/Api/middleware/WorkspacePermissionMiddleware";
import type Context from "@core/Context/Context";
import {
	INIT_NEW_CATALOG_NO_DEFAULT_GROUP,
	INIT_NEW_CATALOG_REPOSITORY_ALREADY_EXISTS,
	type PrepareNewCatalogResult,
} from "@ext/enterpriseCommon/logic/Catalog/InitNewCatalogResult";
import {
	getLocalCatalogRepositoryNames,
	renameNewCatalog,
} from "@ext/enterpriseCommon/logic/Catalog/publishNewCatalog";
import { resolveGesRepositoryName } from "@ext/enterpriseCommon/logic/Catalog/resolveGesRepositoryName";
import { configureCatalogPermission } from "@ext/security/logic/Permission/Permissions";
import assert from "assert";
import { Command } from "../../types/Command";

const prepareNewCatalog: Command<
	{ ctx: Context; oldCatalogName: string; newCatalogTitle: string; newRepositoryName: string; group?: string },
	PrepareNewCatalogResult
> = Command.create({
	path: "enterprise/prepareNewCatalog",

	middlewares: [new AuthorizeMiddleware(), new WorkspacePermissionMiddleware(configureCatalogPermission)],

	kind: ResponseKind.json,

	async do({ ctx, oldCatalogName, newCatalogTitle, newRepositoryName, group }) {
		if (!oldCatalogName) throw new Error("oldCatalogName is required");
		if (!newRepositoryName) throw new Error("newRepositoryName is required");

		if (getLocalCatalogRepositoryNames(this._app, oldCatalogName).includes(newRepositoryName)) {
			return { success: false, errorCode: INIT_NEW_CATALOG_REPOSITORY_ALREADY_EXISTS };
		}

		const answer = await resolveGesRepositoryName(this._app, ctx, oldCatalogName, {
			repositoryName: newRepositoryName,
			group,
		});

		if (!("repositoryName" in answer)) return { success: false, errorCode: INIT_NEW_CATALOG_NO_DEFAULT_GROUP };
		assert(answer.group, "GES answered without a group");
		if (answer.isRepositoryNameAlreadyExists) {
			return { success: false, errorCode: INIT_NEW_CATALOG_REPOSITORY_ALREADY_EXISTS };
		}

		return renameNewCatalog({
			app: this._app,
			commands: this._commands,
			ctx,
			oldCatalogName,
			newCatalogTitle,
			newRepositoryName,
			data: { name: newRepositoryName, group: answer.group },
		});
	},

	params(ctx, q) {
		return {
			ctx,
			oldCatalogName: decodeURIComponent(q.oldCatalogName ?? "").trim(),
			newCatalogTitle: decodeURIComponent(q.newCatalogTitle ?? "").trim(),
			newRepositoryName: decodeURIComponent(q.newRepositoryName ?? "").trim(),
			group: decodeURIComponent(q.group ?? "").trim() || undefined,
		};
	},
});

export default prepareNewCatalog;
