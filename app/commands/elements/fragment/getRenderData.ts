import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import type { FragmentRenderData } from "@ext/markdown/elements/fragment/edit/model/types";
import { getFragmentRenderData, missingFragment } from "@ext/markdown/elements/fragment/logic/resolveFragment";
import SecurityRules from "@ext/security/logic/SecurityRules";

const getRenderData: Command<
	{ ctx: Context; fragmentId: string; catalogName: string; scope?: string },
	FragmentRenderData | null
> = Command.create({
	path: "elements/fragment/getRenderData",

	kind: ResponseKind.json,

	middlewares: [new ReloadConfirmMiddleware()],

	async do({ ctx, fragmentId, catalogName, scope }) {
		const { wm, parserContextFactory } = this._app;
		const workspace = wm.current();

		const catalog = await workspace.getCatalog(catalogName, ctx);
		if (!catalog || !SecurityRules.canReadCatalog(ctx.user, catalog.perms, catalog.name)) return null;

		const { resolved, unavailable } = await ArticleProvider.lookup(catalog, "fragment", fragmentId, scope);
		if (!resolved) return await missingFragment(catalog, fragmentId, scope, unavailable);
		const foreign = resolved.owner !== catalog;
		if (foreign && !SecurityRules.canReadCatalog(ctx.user, resolved.owner.perms, resolved.owner.name)) return null;

		const context = await parserContextFactory.fromArticle(
			resolved.article,
			resolved.owner,
			convertContentToUiLanguage(ctx.contentLanguage || catalog.props.language),
		);

		const data = await getFragmentRenderData(fragmentId, resolved.article, context);
		return { ...data, owner: resolved.owner.name, foreign };
	},

	params(ctx, q) {
		const fragmentId = q.fragmentId;
		const catalogName = q.catalogName;
		const scope = q.scope;
		return { ctx, fragmentId, catalogName, scope };
	},
});

export default getRenderData;
