import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { WorkspacePermissionMiddleware } from "@core/Api/middleware/WorkspacePermissionMiddleware";
import type Context from "@core/Context/Context";
import type {
	InitNewCatalogResult,
	PreparedGitStorageData,
} from "@ext/enterpriseCommon/logic/Catalog/InitNewCatalogResult";
import { initNewCatalog as initPreparedCatalog } from "@ext/enterpriseCommon/logic/Catalog/publishNewCatalog";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import { configureCatalogPermission } from "@ext/security/logic/Permission/Permissions";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import assert from "assert";
import { Command } from "../../types/Command";

const initNewCatalog: Command<
	{ ctx: Context; oldCatalogName: string; data: PreparedGitStorageData },
	InitNewCatalogResult
> = Command.create({
	path: "enterpriseCloud/initNewCatalog",

	middlewares: [new AuthorizeMiddleware(), new WorkspacePermissionMiddleware(configureCatalogPermission)],

	kind: ResponseKind.json,

	async do({ ctx, oldCatalogName, data }) {
		const { wm, rp } = this._app;

		const sourceDatas = rp.getSourceDatas(ctx, wm.current().path());
		const source = sourceDatas.find((sourceData) => sourceData.sourceType === SourceType.gitLab);
		assert(source, "GitLab source data is required");

		return initPreparedCatalog({
			app: this._app,
			commands: this._commands,
			ctx,
			oldCatalogName,
			data,
			source: source as GitSourceData,
		});
	},

	params(ctx, q, body) {
		assert(typeof body?.name === "string" && body.name, "name is required");
		assert(typeof body?.group === "string" && body.group, "group is required");
		assert(body.title === undefined || typeof body.title === "string", "title must be a string");

		return {
			ctx,
			oldCatalogName: decodeURIComponent(q.repositoryName ?? "").trim(),
			data: body as PreparedGitStorageData,
		};
	},
});

export default initNewCatalog;
