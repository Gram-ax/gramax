import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import isYamlDataPath from "@core/FileProvider/Path/isYamlDataPath";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import type HashItem from "@core/Hash/HashItems/HashItem";
import HashItemContent from "@core/Hash/HashItems/HashItemContent";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import DbDiagram from "@core-ui/DbDiagram";
import SecurityRules from "@ext/security/logic/SecurityRules";
import { Command } from "../../../types/Command";

const getDbDiagram: Command<
	{
		ctx: Context;
		path: Path;
		articlePath: Path;
		catalogName: string;
		tags: string;
		primary: string;
		shouldDraw: boolean;
	},
	{ hashItem: HashItem; mime: MimeTypes } | undefined
> = Command.create({
	path: "dbDiagram",

	kind: ResponseKind.blob,

	async do({ ctx, path, articlePath, catalogName, tags, primary, shouldDraw }) {
		const { wm, tablesManager } = this._app;
		const workspace = wm.current();

		const catalog = await workspace.getCatalog(catalogName, ctx);
		if (!catalog || !SecurityRules.canReadCatalog(ctx.user, catalog.perms, catalog.name)) return;
		const fp = workspace.getFileProvider();
		const diagram = new DbDiagram(tablesManager, fp);

		const article = catalog.findItemByItemPath<Article>(articlePath);
		await parseContent(article, catalog, ctx, this._app.parser, this._app.parserContextFactory);

		const hashItem = await article.parsedContent.read((p) => {
			const resourceManager = p.parsedContext.getResourceManager();
			const diagramPath = resourceManager.getAbsolutePath(path);
			if (!isYamlDataPath(diagramPath) || !SecurityRules.canReadCatalogPath(catalog.basePath, diagramPath))
				return null;
			const diagramRef = fp.getItemRef(diagramPath);

			const key = diagramRef.path.value + diagramRef.storageId;

			return new HashItemContent(key, async () => {
				await diagram.addDiagram(diagramRef, tags, ctx.ui, resourceManager.rootPath, primary);
				return shouldDraw ? diagram.draw() : JSON.stringify(diagram.getData());
			});
		});

		if (!hashItem) return;

		return {
			hashItem,
			mime: shouldDraw ? MimeTypes.png : MimeTypes.json,
		};
	},

	params(ctx, query) {
		return {
			ctx,
			tags: query.tags ?? "",
			primary: query.primary,
			path: new Path(query.path),
			catalogName: query.catalogName,
			shouldDraw: query.draw === "true",
			articlePath: new Path(query.articlePath),
		};
	},
});

export default getDbDiagram;
