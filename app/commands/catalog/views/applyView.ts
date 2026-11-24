import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import type { Article } from "@core/FileStructue/Article/Article";
import SecurityRules from "@ext/security/logic/SecurityRules";
import assert from "assert";

export interface ApplyViewResult {
	redirectTo: string | null;
}

const applyView: Command<
	{ ctx: Context; catalogName: string; viewId: string; articleLogicPath?: string },
	ApplyViewResult
> = Command.create({
	path: "catalog/views/apply",

	kind: ResponseKind.json,

	async do({ catalogName, viewId, articleLogicPath, ctx }) {
		const { wm, sitePresenterFactory } = this._app;
		const workspace = wm.current();
		const catalog = await workspace.getCatalog(catalogName, ctx);
		assert(catalog, "Catalog not found");
		if (!SecurityRules.canReadCatalog(ctx.user, catalog.perms, catalog.name)) return { redirectTo: null };

		await catalog.customProviders.viewProvider.applyView(catalog, viewId);

		for (const article of catalog.getItems()) {
			await (article as Article).parsedContent.write(() => null);
		}

		if (!articleLogicPath) return { redirectTo: null };

		const viewedCatalog = await workspace.getCatalog(catalogName, ctx);
		const sp = sitePresenterFactory.fromContext(ctx);
		const { article } = sp.getArticleOfCatalog(viewedCatalog, articleLogicPath.split("/"));
		if (article) return { redirectTo: null };

		const { article: firstVisible } = sp.getArticleOfCatalog(viewedCatalog, [viewedCatalog.name]);
		if (!firstVisible) return { redirectTo: null };

		return { redirectTo: await viewedCatalog.getPathname(firstVisible) };
	},

	params(ctx, q) {
		const catalogName = q.catalogName;
		const viewId = q.viewId;
		const articleLogicPath = q.articleLogicPath;
		return { ctx, catalogName, viewId, articleLogicPath };
	},
});

export default applyView;
