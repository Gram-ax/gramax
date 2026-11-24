import { isServerMode } from "@app/resolveModule/env";
import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { NotificationTarget } from "@ext/enterprise/notifications/center/types";
import SecurityRules from "@ext/security/logic/SecurityRules";
import { catalogResourceId } from "./catalogResourceId";

const resolve: Command<{ ctx: Context; resourceId: string; path: string }, NotificationTarget> = Command.create({
	path: "enterprise/notifications/resolve",

	kind: ResponseKind.json,

	async do({ ctx, resourceId, path }) {
		const catalogName = resourceId.split("/").pop();
		const found = await this._app.wm.current().getCatalog(catalogName, ctx);
		// A namesake from another group is not this catalog. A portal has nothing to load: what it lacks is closed.
		const catalog = found && (await catalogResourceId(found)) === resourceId ? found : null;
		if (!catalog) return isServerMode() ? { kind: "noAccess" } : { kind: "catalogNotLoaded", catalogName };
		if (!SecurityRules.canReadCatalog(ctx.user, catalog.perms, catalog.name)) return { kind: "noAccess" };

		const article = catalog.findItemByItemPath<Article>(catalog.getItemRefPath(new Path(path)));
		if (!article) return { kind: "deleted" };
		return { kind: "article", pathname: await catalog.getPathname(article) };
	},

	params(ctx, q) {
		return { ctx, resourceId: q.resourceId, path: q.path };
	},
});

export default resolve;
