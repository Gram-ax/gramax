import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { WorkspacePermissionMiddleware } from "@core/Api/middleware/WorkspacePermissionMiddleware";
import type Context from "@core/Context/Context";
import {
	INIT_NEW_CATALOG_REPOSITORY_ALREADY_EXISTS,
	type PrepareNewCatalogResult,
} from "@ext/enterpriseCommon/logic/Catalog/InitNewCatalogResult";
import {
	getLocalCatalogRepositoryNames,
	renameNewCatalog,
} from "@ext/enterpriseCommon/logic/Catalog/publishNewCatalog";
import { configureCatalogPermission } from "@ext/security/logic/Permission/Permissions";
import assert from "assert";
import { GesCloudApi } from "../../../core/extensions/enterprise-cloud/GesCloudApi";
import { makeSourceApi } from "../../../core/extensions/git/actions/Source/makeSourceApi";
import type GitSourceData from "../../../core/extensions/git/core/model/GitSourceData.schema";
import type GitStorageData from "../../../core/extensions/git/core/model/GitStorageData";
import SourceType from "../../../core/extensions/storage/logic/SourceDataProvider/model/SourceType";
import CatalogExistsError from "../../../core/extensions/storage/models/CatalogExistsError";
import { Command } from "../../types/Command";

const prepareNewCatalog: Command<
	{ ctx: Context; oldCatalogName: string; newCatalogTitle: string; newRepositoryName: string },
	PrepareNewCatalogResult
> = Command.create({
	path: "enterpriseCloud/prepareNewCatalog",

	middlewares: [new AuthorizeMiddleware(), new WorkspacePermissionMiddleware(configureCatalogPermission)],

	kind: ResponseKind.json,

	async do({ ctx, oldCatalogName, newCatalogTitle, newRepositoryName }) {
		if (!oldCatalogName) throw new Error("oldCatalogName is required");
		if (!newRepositoryName) throw new Error("newRepositoryName is required");

		const workspace = this._app.wm.current();
		const catalog = await workspace.getCatalog(oldCatalogName, ctx);
		assert(catalog, `Catalog not found: ${oldCatalogName}`);

		if (getLocalCatalogRepositoryNames(this._app, oldCatalogName).includes(newRepositoryName)) {
			return { success: false, errorCode: INIT_NEW_CATALOG_REPOSITORY_ALREADY_EXISTS };
		}

		const sourceDatas = this._app.rp.getSourceDatas(ctx, workspace.path());
		const gitlabSourceData = sourceDatas.find((sourceData) => sourceData.sourceType === SourceType.gitLab);
		const gesCloudApi = new GesCloudApi((await this._app.enterpriseCloudManager.getConfig()).url);
		const initData = await gesCloudApi.getCatalogInitData();

		const data: GitStorageData = {
			source: gitlabSourceData as GitSourceData,
			name: newRepositoryName,
			group: initData.git.group,
		};

		try {
			await makeSourceApi(data.source).assertStorageExist(data);
		} catch (error) {
			if (error instanceof CatalogExistsError) {
				return { success: false, errorCode: INIT_NEW_CATALOG_REPOSITORY_ALREADY_EXISTS };
			}

			throw error;
		}

		return renameNewCatalog({
			app: this._app,
			commands: this._commands,
			ctx,
			oldCatalogName,
			newCatalogTitle,
			newRepositoryName,
			data: { name: data.name, group: data.group },
		});
	},

	params(ctx, q) {
		return {
			ctx,
			oldCatalogName: decodeURIComponent(q.oldCatalogName ?? "").trim(),
			newCatalogTitle: decodeURIComponent(q.newCatalogTitle ?? "").trim(),
			newRepositoryName: decodeURIComponent(q.newRepositoryName ?? "").trim(),
		};
	},
});

export default prepareNewCatalog;
