import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import CatalogViewRules from "@ext/catalog/views/logic/rules/CatalogViewRules";
import ViewFilter, { type OrderValue } from "@ext/properties/logic/ViewFilter";
import ViewLocalizationFilter from "@ext/properties/logic/viewLocalizationFilter";
import type { PropertyValue, ViewRenderGroup } from "@ext/properties/models";
import { Display } from "@ext/properties/models/display";
import RuleProvider from "@ext/rules/RuleProvider";

const DISPLAY_VALUES = new Set<string>(Object.values(Display));

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const getNonEmptyString = (value: unknown): string | undefined =>
	typeof value === "string" && value.length > 0 ? value : undefined;

const toStringArray = (value: unknown): string[] =>
	Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

const toPropertyValues = (value: unknown): OrderValue[] => {
	if (!Array.isArray(value)) return [];
	const result: OrderValue[] = [];
	for (const item of value) {
		if (!isRecord(item) || typeof item.id !== "string" || item.id.length === 0) continue;
		result.push({ id: item.id, value: toStringArray(item.value) });
	}
	return result;
};

const toDisplay = (value: unknown): Display =>
	typeof value === "string" && DISPLAY_VALUES.has(value) ? (value as Display) : Display.List;

const getViewRenderData: Command<
	{
		ctx: Context;
		catalogName?: string;
		defs?: PropertyValue[];
		orderby?: OrderValue[];
		groupby?: string[];
		select?: string[];
		display?: Display;
		articlePath?: Path;
	},
	ViewRenderGroup[]
> = Command.create({
	path: "catalog/view/getRenderData",

	kind: ResponseKind.json,

	middlewares: [new ReloadConfirmMiddleware()],

	async do({ display, catalogName, defs, orderby, groupby, select, articlePath, ctx }) {
		const validCatalogName = getNonEmptyString(catalogName);
		const validArticlePath = articlePath instanceof Path && articlePath.value.length > 0 ? articlePath : undefined;
		if (!validCatalogName || !validArticlePath) return [];

		const { wm, parserContextFactory, parser } = this._app;
		const workspace = wm.current();
		const catalog = await workspace.getCatalog(validCatalogName, ctx);
		if (!catalog) return [];
		const itemFilters = [
			...new RuleProvider(ctx, undefined, undefined).getItemFilters(),
			new CatalogViewRules(catalog).getItemFilter(),
			new ViewLocalizationFilter().getItemFilter(),
		];

		const allArticles = (await catalog.deref.getItems(itemFilters)) as Article[];
		const currentArticle = catalog.findItemByItemPath<Article>(validArticlePath);
		if (!currentArticle) return [];

		return await new ViewFilter(
			toPropertyValues(defs),
			toPropertyValues(orderby),
			toStringArray(groupby),
			toStringArray(select),
			allArticles,
			currentArticle,
			catalog,
			toDisplay(display),
			itemFilters,
			parserContextFactory,
			parser,
			ctx,
		).getFilteredArticles();
	},

	params(ctx, q, body) {
		const catalogName = getNonEmptyString(q.catalogName);
		const rawArticlePath = getNonEmptyString(q.articlePath);
		const articlePath = rawArticlePath ? new Path(rawArticlePath) : undefined;
		const data = isRecord(body) ? body : undefined;
		return {
			ctx,
			catalogName,
			articlePath,
			defs: toPropertyValues(data?.defs),
			orderby: toPropertyValues(data?.orderby),
			groupby: toStringArray(data?.groupby),
			select: toStringArray(data?.select),
			display: toDisplay(data?.display),
		};
	},
});

export default getViewRenderData;
