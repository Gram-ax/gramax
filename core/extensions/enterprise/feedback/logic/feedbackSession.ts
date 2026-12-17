import { isServerMode } from "@app/resolveModule/env";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { PortalSettings } from "@core/FileStructue/Catalog/portalProps";
import getArticleBreadcrumbs from "@ext/article/utils/getArticleBreadcrumbs";
import FeedbackApi from "@ext/enterprise/feedback/FeedbackApi";
import { isFeatureOn } from "@ext/enterprise/feedback/logic/articleRating";
import { type CommentMarkdown, commentMarkdown } from "@ext/enterprise/feedback/logic/commentMarkdown";
import type { FeedbackArticle } from "@ext/enterprise/feedback/types";
import { catalogResourceId } from "@ext/enterprise/notifications/logic/catalogResourceId";
import { getGesUserToken } from "@ext/enterprise/utils/getGesUserToken";

type FeedbackSession =
	| { kind: "off" }
	| { kind: "guest" }
	| { kind: "ready"; api: FeedbackApi; article: FeedbackArticle; markdown: CommentMarkdown };

const OFF: FeedbackSession = { kind: "off" };

// The server checks the switches too: hidden controls alone would not keep a reader from calling the command.
export const openFeedbackSession = async (
	app: Application,
	ctx: Context,
	catalogName: string,
	articlePath: Path,
	feature: keyof PortalSettings,
): Promise<FeedbackSession> => {
	const workspace = app.wm.current();
	const { enterprise } = await workspace.config();
	const catalog = await workspace.getCatalog(catalogName, ctx);
	if (!enterprise?.gesUrl || !catalog) return OFF;
	const { resolvedVersion, portal } = catalog.props;
	if (!isFeatureOn(feature, { gesUrl: enterprise.gesUrl, modules: enterprise.modules, resolvedVersion, portal }))
		return OFF;

	// GES finds the resource of the catalog by its name: a catalog without a git resource has no feedback.
	const article = catalog.findItemByItemPath<Article>(articlePath);
	if (!article || !(await catalogResourceId(catalog))) return OFF;

	const token = getGesUserToken(ctx, app.rp.getSourceDatas(ctx, workspace.path()), enterprise.gesUrl);
	if (!token) return { kind: "guest" };

	return {
		kind: "ready",
		api: new FeedbackApi(enterprise.gesUrl, token),
		article: {
			catalog: catalog.name,
			article: catalog.deref.relativeLogicPath(article.logicPath),
			title: article.getTitle(),
			file: catalog.getRepositoryRelativePath(article.ref).value,
			catalogTitle: catalog.props.title ?? catalog.name,
			titlePath: (await getArticleBreadcrumbs(catalog, article)).map(({ title }) => title),
			// Only the portal knows the address readers open; an editor's own address would overwrite it.
			...(isServerMode() && { portalUrl: `${ctx.domain}${app.conf.basePath.value}` }),
		},
		markdown: commentMarkdown(app, ctx, catalog, article),
	};
};
