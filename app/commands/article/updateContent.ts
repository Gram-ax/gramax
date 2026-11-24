import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import { parseWrittenContent } from "@core/FileStructue/Article/parseContent";
import { assertItemChangeable } from "@core/FileStructue/Catalog/CatalogBehavior";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import type { JSONContent } from "@tiptap/core";

const updateContent: Command<{ ctx: Context; articlePath: Path; catalogName: string; editTree: JSONContent }, void> =
	Command.create({
		path: "article/updateContent",

		kind: ResponseKind.json,

		middlewares: [new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

		async do({ ctx, articlePath, catalogName, editTree }) {
			const { formatter, parser, parserContextFactory, wm } = this._app;
			const workspace = wm.current();

			const catalog = await workspace.getCatalog(catalogName, ctx);
			if (!catalog) return;

			const article = catalog.findItemByItemPath<Article>(articlePath);
			if (!article) return;
			assertItemChangeable(catalog, article);

			const context = await parserContextFactory.fromArticle(
				article,
				catalog,
				convertContentToUiLanguage(ctx.contentLanguage || catalog.props.language),
			);
			// The editor's tree never carries the leading heading: parsing lifts it into the title. A reread
			// of the file between opening and saving (a sync, a watcher event) drops that title from memory,
			// so it is lifted again here — the body without the heading would otherwise leave no title at all.
			// Without `parseContent`'s wait: this write runs under the editor's pending-write mark of the same article.
			if (!article.props.title) await parseWrittenContent(article, catalog, ctx, parser, parserContextFactory);

			const markdown = await formatter.render(editTree, context);
			await article.updateContent(markdown);
			await article.parsedContent.write(async () => parser.parse(await article.getContent(), context));
			await article.events.emit("item-update-content", { item: article });
		},

		params(ctx, q, body) {
			const articlePath = new Path(q.path);
			const catalogName = q.catalogName;
			const editTree = body as JSONContent;
			return { ctx, articlePath, catalogName, editTree };
		},
	});

export default updateContent;
