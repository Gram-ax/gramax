import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { type Link, linkedArticles } from "@ext/properties/logic/linkedArticles";

const get: Command<{ ctx: Context; catalogName: string; articlePath: string }, Link[]> = Command.create({
	path: "catalog/links/backlinks/get",

	kind: ResponseKind.json,

	async do({ catalogName, articlePath, ctx }) {
		const { sitePresenterFactory, relations } = this._app;
		const workspace = this._app.wm.current();
		const catalog = await workspace.getCatalog(catalogName, ctx);

		if (!catalog) return;
		const sp = sitePresenterFactory.fromContext(ctx);
		const parse = sp.parseIfParsable.bind(sp, catalog);
		const backlinks = await relations.backlinksOf(catalog, new Path(articlePath), parse);
		return linkedArticles(
			catalog,
			backlinks.map((article) => article.ref.path.value),
			parse,
		);
	},

	params(ctx, q) {
		const catalogName = q.catalogName;
		const articlePath = q.articlePath;
		return { ctx, catalogName, articlePath };
	},
});

export default get;
