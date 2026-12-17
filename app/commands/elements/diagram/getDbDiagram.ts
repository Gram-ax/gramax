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

const getNonEmptyString = (value: unknown): string | undefined =>
	typeof value === "string" && value.trim().length > 0 ? value : undefined;

const getPath = (value: unknown): Path | undefined => {
	if (value instanceof Path) return value.value.trim().length > 0 ? value : undefined;
	const raw = getNonEmptyString(value);
	return raw ? new Path(raw) : undefined;
};

const getDbDiagram: Command<
	{
		ctx: Context;
		path?: Path;
		articlePath?: Path;
		catalogName?: string;
		tags?: string;
		primary?: string;
		shouldDraw?: boolean;
	},
	{ hashItem: HashItem; mime: MimeTypes } | undefined
> = Command.create({
	path: "dbDiagram",

	kind: ResponseKind.blob,

	async do({ ctx, path, articlePath, catalogName, tags, primary, shouldDraw }) {
		const validCatalogName = getNonEmptyString(catalogName);
		const validPath = getPath(path);
		const validArticlePath = getPath(articlePath);
		if (!validCatalogName || !validPath || !validArticlePath) return;

		const { wm, tablesManager } = this._app;
		const workspace = wm.current();

		const catalog = await workspace.getCatalog(validCatalogName, ctx);
		if (!catalog || !SecurityRules.canReadCatalog(ctx.user, catalog.perms, catalog.name)) return;
		const fp = workspace.getFileProvider();
		const diagram = new DbDiagram(tablesManager, fp);

		const article = catalog.findItemByItemPath<Article>(validArticlePath);
		if (!article) return;
		await parseContent(article, catalog, ctx, this._app.parser, this._app.parserContextFactory);

		const validTags = typeof tags === "string" ? tags : "";
		const validPrimary = typeof primary === "string" ? primary : undefined;

		const hashItem = await article.parsedContent.read((p) => {
			if (!p) return null;
			const resourceManager = p.parsedContext.getResourceManager();
			const diagramPath = resourceManager.getAbsolutePath(validPath);
			if (!isYamlDataPath(diagramPath) || !SecurityRules.canReadCatalogPath(catalog.basePath, diagramPath))
				return null;
			const diagramRef = fp.getItemRef(diagramPath);

			const key = diagramRef.path.value + diagramRef.storageId;

			return new HashItemContent(key, async () => {
				await diagram.addDiagram(diagramRef, validTags, ctx.ui, resourceManager.rootPath, validPrimary);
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
			tags: typeof query.tags === "string" ? query.tags : "",
			primary: typeof query.primary === "string" ? query.primary : undefined,
			path: getPath(query.path),
			catalogName: getNonEmptyString(query.catalogName),
			shouldDraw: query.draw === "true",
			articlePath: getPath(query.articlePath),
		};
	},
});

export default getDbDiagram;
