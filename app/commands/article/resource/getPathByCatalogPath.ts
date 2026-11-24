import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import SecurityRules from "@ext/security/logic/SecurityRules";

const getPathByCatalogPath: Command<
	{
		path: Path;
		ctx: Context;
		catalogName: string;
	},
	string
> = Command.create({
	path: "article/resource/getPathByCatalogPath",

	kind: ResponseKind.plain,

	middlewares: [new AuthorizeMiddleware()],

	async do({ path, catalogName, ctx }) {
		const { wm } = this._app;
		const workspace = wm.current();
		const catalog = await workspace.getCatalog(catalogName, ctx);
		if (!catalog || !SecurityRules.canReadCatalog(ctx.user, catalog.perms, catalog.name)) {
			addEvent("no-catalog", Level.Internal, { catalogName });
			return;
		}

		return catalog.basePath.join(path).value;
	},

	params(ctx, q) {
		const path = new Path(q.path);
		const catalogName = q.catalogName;
		return { ctx, path, catalogName };
	},
});

export default getPathByCatalogPath;
