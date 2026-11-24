import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { filesOnlyItsOwn, parseWith } from "@core/Resource/fileReferrers";
import { trashThenDelete } from "@core/Resource/trashResources";
import ArticleProvider, { type ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";

const remove: Command<{ ctx: Context; catalogName: string; id: string; type: ArticleProviderType }, void> =
	Command.create({
		path: "article/provider/remove",

		middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

		kind: ResponseKind.none,

		async do({ ctx, catalogName, id, type }) {
			const { wm, sitePresenterFactory, parser, parserContextFactory, appTrash } = this._app;
			const workspace = wm.current();
			const catalog = await workspace.getCatalog(catalogName, ctx);
			if (!catalog) return;

			const provider = ArticleProvider.getProvider(catalog, type);
			const sp = sitePresenterFactory.fromContext(ctx);
			await sp.parseAllItems(catalog);

			const article = provider.getArticle(id);
			if (!article) return provider.remove(id, parser, parserContextFactory, ctx);

			const parse = parseWith(this._app, ctx, catalog);
			await parse(article);
			const resourceManager = await article.parsedContent.read((p) => p.parsedContext.getResourceManager());
			const bySrc = new Map(
				resourceManager.resources.map((src) => [resourceManager.getAbsolutePath(src).value, src]),
			);
			const files = [...bySrc.keys()].map((file) => new Path(file));
			const fp = workspace.getFileProvider();
			for (const file of await filesOnlyItsOwn(article, catalog, fp, files, parse))
				await trashThenDelete(appTrash, fp, catalog, resourceManager, bySrc.get(file.value), ctx);
			await provider.remove(id, parser, parserContextFactory, ctx, true);
		},

		params(ctx, q) {
			const id = q.id;
			const type = q.type as ArticleProviderType;
			return { ctx, catalogName: q.catalogName, id, type };
		},
	});

export default remove;
