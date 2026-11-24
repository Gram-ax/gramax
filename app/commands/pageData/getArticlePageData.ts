import { ResponseKind } from "@app/types/ResponseKind";
import type PageDataContext from "@core/Context/PageDataContext";
import Path from "@core/FileProvider/Path/Path";
import type { ArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import type { ArticlePageDataParams } from "@core/SitePresenter/types/PageDataParams";
import type { Workspace } from "@ext/workspace/Workspace";
import resolveArticlePageData from "../../../core/extensions/article/utils/resolveArticlePageData";
import { Command } from "../../types/Command";

type Params = ArticlePageDataParams & {
	/** Set by the article refresh: `path` is then the article's file in this catalog, not a URL path. */
	catalogName?: string;
};

// A catalog below the workspace root is named differently from its folder, while page data is looked up
// by catalog name.
const toCatalogNamePath = async (
	workspace: Workspace | undefined,
	catalogName: string,
	filePath: string,
): Promise<string> => {
	const catalog = await workspace?.getBaseCatalog(catalogName);
	const inCatalog = catalog?.toCatalogRelativePath(new Path(filePath));
	return inCatalog ? Path.join(catalog.name, inCatalog.value) : filePath;
};

const getArticlePageData: Command<Params, { data: ArticlePageData; context: PageDataContext }> = Command.create({
	path: "page/getArticlePageData",

	kind: ResponseKind.json,

	flags: ["otel-omit-result"],

	async do({ catalogName, ...props }: Params) {
		const path = catalogName
			? await toCatalogNamePath(this._app.wm.maybeCurrent(), catalogName, props.path)
			: props.path;
		return resolveArticlePageData(this._app, this._commands, { ...props, path });
	},

	params(ctx, q) {
		const path = q.path;
		const mode = q.mode;
		const diff = q.diff;
		const catalogName = q.catalogName;
		return { ctx, path, mode, diff, catalogName };
	},
});

export default getArticlePageData;
