import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import ArticleParser from "@core/FileStructue/Article/ArticleParser";
import { countPublishChanges, type PublishChangesCount } from "@ext/git/core/GitPublish/logic/countPublishChanges";

const ZERO_COUNT: PublishChangesCount = { simple: 0, extended: 0 };

const getPublishChangesCount: Command<{ catalogName: string; ctx: Context }, PublishChangesCount> = Command.create({
	path: "versionControl/diff/getPublishChangesCount",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware()],

	async do({ catalogName, ctx }) {
		const { wm, parser, parserContextFactory } = this._app;
		const workspace = wm.current();
		const catalog = await workspace.getContextlessCatalog(catalogName);
		if (!catalog) return ZERO_COUNT;

		const articleParser = new ArticleParser(ctx, parser, parserContextFactory);
		return countPublishChanges(catalog, articleParser, workspace.getFileStructure());
	},

	params(ctx, q) {
		return { ctx, catalogName: q.catalogName };
	},
});

export default getPublishChangesCount;
