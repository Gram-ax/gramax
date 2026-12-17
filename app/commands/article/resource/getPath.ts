import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import parseContent from "@core/FileStructue/Article/parseContent";
import ArticleProvider, { type ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import SecurityRules from "@ext/security/logic/SecurityRules";
import type { Article } from "../../../../core/logic/FileStructue/Article/Article";

const getPath: Command<
	{
		path: Path;
		ctx: Context;
		articlePath: Path;
		catalogName: string;
		providerType: ArticleProviderType;
	},
	string
> = Command.create({
	path: "article/resource/getPath",

	kind: ResponseKind.plain,

	middlewares: [new AuthorizeMiddleware()],

	async do({ path, catalogName, articlePath, ctx, providerType }) {
		const { parser, parserContextFactory, wm } = this._app;
		const workspace = wm.current();
		const catalog = await workspace.getCatalog(catalogName, ctx);
		if (!catalog || !SecurityRules.canReadCatalog(ctx.user, catalog.perms, catalog.name)) {
			addEvent("no-catalog", Level.Internal, { catalogName });
			return;
		}

		const article = providerType
			? await ArticleProvider.getProvider(catalog, providerType).getArticle(articlePath.value)
			: catalog.findItemByItemPath<Article>(articlePath);

		if (!article) return;
		await parseContent(article, catalog, ctx, parser, parserContextFactory);

		return await article.parsedContent.read((p) => {
			return p.parsedContext.getResourceManager()?.getAbsolutePath(path).value;
		});
	},

	params(ctx, q) {
		const path = new Path(q.path);
		const catalogName = q.catalogName;
		const articlePath = new Path(q.articlePath);
		const providerType = q.providerType as ArticleProviderType;
		return { ctx, path, catalogName, articlePath, providerType };
	},
});

export default getPath;
