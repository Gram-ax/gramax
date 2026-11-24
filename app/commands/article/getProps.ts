import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import SecurityRules from "@ext/security/logic/SecurityRules";
import { Command } from "../../types/Command";

const getProps: Command<{ catalogName: string; articlePath: Path; ctx: Context }, ClientArticleProps> = Command.create({
	path: "article/getProps",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware()],

	async do({ catalogName, articlePath, ctx }) {
		const { sitePresenterFactory, wm } = this._app;
		const workspace = wm.current();

		const catalog = await workspace.getCatalog(catalogName, ctx);
		if (!catalog || !SecurityRules.canReadCatalog(ctx.user, catalog.perms, catalog.name)) return;
		const fp = workspace.getFileProvider();
		const itemRef = fp.getItemRef(articlePath);
		const article = catalog.findItemByItemRef<Article>(itemRef);
		if (!article) return;
		return sitePresenterFactory
			.fromContext(ctx)
			.serializeArticleProps(article, await catalog.getPathname(article), catalog);
	},

	params(ctx, q) {
		const catalogName = q.catalogName;
		const articlePath = new Path(q.path);
		return { ctx, catalogName, articlePath };
	},
});

export default getProps;
