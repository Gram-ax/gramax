import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { MaterialUsageTarget } from "@ext/serach/Searcher";

const getArticlesWithFragment: Command<
	{ catalogName: string; fragmentId: string; ctx: Context; signal?: AbortSignal },
	{ pathname: string; title: string; target: MaterialUsageTarget }[]
> = Command.create({
	path: "elements/fragment/getArticlesWithFragment",

	kind: ResponseKind.json,

	middlewares: [new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ catalogName, fragmentId, ctx, signal }) {
		const { wm, searcherManager } = this._app;
		const workspace = wm.current();

		const catalog = await workspace.getCatalog(catalogName, ctx);
		const searcher = searcherManager.getSearcher();
		const lookup = catalog && (await ArticleProvider.lookup(catalog, "fragment", fragmentId));
		if (!searcher.materialUsages || !lookup?.resolved || lookup.unavailable.length)
			throw new DefaultError(null, undefined, { messageTemplate: { key: "try-again", values: {} } });
		const result: { pathname: string; title: string; target: MaterialUsageTarget }[] = [];
		let complete = false;
		for await (const event of searcher.materialUsages({
			material: {
				kind: "fragment",
				owner: lookup.resolved.owner.name,
				path: lookup.resolved.article.ref.path.removeExtraSymbols.value,
			},
			selectionReference: { kind: "fragment", id: fragmentId, lookedUpIn: catalog.name },
			workspacePath: workspace.path(),
			coverage: { type: "catalog", catalogName: catalog.name },
			ctx,
			signal,
		})) {
			if (event.type === "catalog")
				result.push(
					...event.items.map(({ article, target }) => ({
						pathname: article.pathname,
						title: article.title,
						target,
					})),
				);
			else complete = event.type === "complete";
		}
		if (!complete) throw new DefaultError(null, undefined, { messageTemplate: { key: "try-again", values: {} } });
		return result;
	},

	params(ctx, q, _body, signal) {
		return { catalogName: q.catalogName, fragmentId: q.fragmentId, ctx, signal };
	},
});

export default getArticlesWithFragment;
