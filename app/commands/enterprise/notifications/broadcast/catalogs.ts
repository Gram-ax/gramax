import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import type { BroadcastCatalog } from "@ext/enterprise/notifications/broadcast/types";
import { catalogResourceId } from "@ext/enterprise/notifications/logic/catalogResourceId";
import getCatalogNameWithoutCommitOid from "@ext/git/actions/Revisions/logic/utils/getCatalogNameWithoutCommitOid";
import { getAccessibleCatalogs } from "@ext/security/logic/getAccessibleCatalogs";
import { configureWorkspacePermission } from "@ext/security/logic/Permission/Permissions";

const catalogs: Command<{ ctx: Context }, BroadcastCatalog[]> = Command.create({
	path: "enterprise/notifications/broadcast/catalogs",
	kind: ResponseKind.json,
	middlewares: [new DesktopModeMiddleware()],
	async do({ ctx }) {
		const workspace = this._app.wm.current();
		if (
			!ctx.user.isLogged ||
			!ctx.user.workspacePermission.enough(workspace.path(), configureWorkspacePermission) ||
			!(await workspace.config()).enterprise?.gesUrl
		)
			return [];
		const entries = getAccessibleCatalogs(ctx.user, workspace.getAllCatalogs().values()).filter(
			(entry) => !entry.props.isCloning && entry.name === getCatalogNameWithoutCommitOid(entry.name),
		);
		const options = await entries.mapAsync(async (entry) => {
			if (!(await catalogResourceId(entry))) return null;
			return {
				name: entry.name,
				title: entry.props.title || entry.name,
				pathname: await entry.getPathname(),
			};
		});
		return options.filter((option) => option !== null).sort((a, b) => a.title.localeCompare(b.title, ctx.ui));
	},
	params: (ctx) => ({ ctx }),
});

export default catalogs;
