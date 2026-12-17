import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import { linksOfParse } from "@core/Resource/ArticleRelations";
import { getViewLinks } from "@ext/properties/logic/getViewLinks";
import { type Link, linkedArticles } from "@ext/properties/logic/linkedArticles";

const get: Command<{ ctx: Context; catalogName: string; articlePath: string }, Link[]> = Command.create({
	path: "catalog/links/links/get",
	kind: ResponseKind.json,
	async do({ catalogName, articlePath, ctx }) {
		const { sitePresenterFactory, relations } = this._app;
		const catalog = await this._app.wm.current().getCatalog(catalogName, ctx);
		if (!catalog) return;
		const article = catalog.findItemByItemPath<Article>(new Path(articlePath));
		if (!article) return [];
		const sp = sitePresenterFactory.fromContext(ctx);
		const parse = sp.parseIfParsable.bind(sp, catalog);
		if (article.isParseStale() || (await article.parsedContent.isNull())) await parse(article);
		const parsedLinks = await article.parsedContent.read((content) => content && linksOfParse(content).links);
		const links = await relations.linksOf(catalog, [article], parse);
		const viewLinks = await getViewLinks(article, catalog, ctx);
		const paths = [
			...new Set([...links.get(article).links, ...(parsedLinks ?? []), ...viewLinks.map((p) => p.value)]),
		];
		return linkedArticles(catalog, paths, parse);
	},
	params(ctx, q) {
		return { ctx, catalogName: q.catalogName, articlePath: q.articlePath };
	},
});
export default get;
