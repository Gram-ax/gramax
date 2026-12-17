import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { getGesUserToken } from "@ext/enterprise/utils/getGesUserToken";
import assert from "assert";
import { QuizRequestError } from "./QuizRequestError";

export const getQuizCommandContext = async (app: Application, ctx: Context, catalogName: string, articlePath: Path) => {
	const workspace = app.wm.current();
	const config = await workspace.config();
	const gesUrl = config.enterprise?.gesUrl;
	if (!gesUrl || !config.enterprise?.modules?.quiz) throw new QuizRequestError("not-configured");
	const catalog = await workspace.getCatalog(catalogName, ctx);
	assert(catalog, "Catalog not found");
	const article = catalog.findItemByItemPath<Article>(articlePath);
	assert(article, "Article not found");
	const token = getGesUserToken(ctx, app.rp.getSourceDatas(ctx, workspace.path()), gesUrl);
	if (!token) throw new QuizRequestError("unauthorized");
	return { workspace, catalog, article, api: new EnterpriseApi(gesUrl), token };
};
