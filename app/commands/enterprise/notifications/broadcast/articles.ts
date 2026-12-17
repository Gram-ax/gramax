import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import type { Category } from "@core/FileStructue/Category/Category";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { BroadcastArticleOption } from "@ext/enterprise/notifications/broadcast/types";
import { resolveRootCategory } from "@ext/localization/core/catalogExt";
import RuleProvider from "@ext/rules/RuleProvider";

const articles: Command<{ ctx: Context; catalogName: string }, BroadcastArticleOption[]> = Command.create({
	path: "enterprise/notifications/broadcast/articles",

	kind: ResponseKind.json,
	middlewares: [new DesktopModeMiddleware()],

	async do({ ctx, catalogName }) {
		const catalog = await this._app.wm.current().getCatalog(catalogName, ctx);
		const root = catalog && resolveRootCategory(catalog, catalog.props, ctx.contentLanguage);
		if (!root) return [];
		const filters = new RuleProvider(ctx).getItemFilters();
		const visibleItems = (category: Category, breadcrumb: string[]): BroadcastArticleOption[] =>
			category.getFilteredItems(filters, catalog).flatMap((item) => {
				const title = item.getTitle() || item.getFileName();
				const option = { refPath: item.ref.path.value, title, type: item.type, breadcrumb };
				return item.type === ItemType.category
					? [option, ...visibleItems(item as Category, [...breadcrumb, title])]
					: [option];
			});
		return visibleItems(root, []);
	},

	params(ctx, q) {
		return { ctx, catalogName: q.catalogName };
	},
});

export default articles;
