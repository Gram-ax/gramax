import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import type { ArticleProps } from "@core/FileStructue/Article/Article";
import ArticleProvider, { type ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import type { JSONContent } from "@tiptap/react";

const update: Command<
	{
		ctx: Context;
		catalogName: string;
		id: string;
		tree: JSONContent;
		content: string;
		props: ArticleProps;
		type: ArticleProviderType;
	},
	void
> = Command.create({
	path: "article/provider/update",

	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

	kind: ResponseKind.none,

	async do({ ctx, catalogName, id, tree, content, props, type }) {
		const { wm, formatter, parser, parserContextFactory, resourceUpdaterFactory } = this._app;
		const workspace = wm.current();
		const catalog = await workspace.getCatalog(catalogName, ctx);
		if (!catalog) return;

		const provider = ArticleProvider.getProvider(catalog, type);
		if (tree) await provider.updateContent(id, tree, formatter, parserContextFactory, parser, ctx);
		if (content) {
			const tree = await provider.getTreeFromContent(id, content, parser, parserContextFactory, ctx);
			await provider.updateContent(id, tree, formatter, parserContextFactory, parser, ctx);
		}
		if (props) await provider.updateProps(id, resourceUpdaterFactory, props);
	},

	params(ctx, q, body) {
		const tree = body?.tree as JSONContent;
		const props = body?.props as ArticleProps;
		const id = q.id;
		const type = q.type as ArticleProviderType;
		return { ctx, catalogName: q.catalogName, id, tree, content: body?.content, props, type };
	},
});

export default update;
