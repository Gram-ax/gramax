import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import { WorkspacePermissionMiddleware } from "@core/Api/middleware/WorkspacePermissionMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import { uniqueName } from "@core/utils/uniqueName";
import type { StaticSiteCopyStorageData } from "@ext/enterprise-cloud/types/StaticSiteCopy";
import { configureWorkspacePermission } from "@ext/security/logic/Permission/Permissions";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { Command } from "../../types/Command";

const copyStaticSite: Command<
	{ ctx: Context; siteId: string; scopePath: string; catalogName: string },
	{ catalogName: string }
> = Command.create({
	path: "enterpriseCloud/copyStaticSite",

	kind: ResponseKind.json,

	middlewares: [
		new AuthorizeMiddleware(),
		new WorkspacePermissionMiddleware(configureWorkspacePermission),
		new ReloadConfirmMiddleware(),
	],

	async do({ ctx, siteId, scopePath, catalogName }) {
		const { url: gesCloudUrl } = await this._app.enterpriseCloudManager.getConfig();
		const workspace = await this._app.wm.currentOrDefault();
		const name = uniqueName(catalogName, Array.from(workspace.getAllCatalogs().keys()));
		const data: StaticSiteCopyStorageData = {
			name,
			source: {
				sourceType: SourceType.gesCloudSite,
				userName: "",
				userEmail: "",
				gesCloudUrl,
				siteId,
				scopePath,
			},
		};

		await this._commands.storage.startClone.do({
			ctx,
			path: new Path(name),
			data,
			redirectOnClone: RouterPathProvider.getPathname({ catalogName: name }).toString(),
		});

		return { catalogName: name };
	},

	params(ctx, _, body) {
		return { ctx, siteId: body.siteId, scopePath: body.scopePath, catalogName: body.catalogName };
	},
});

export default copyStaticSite;
