import type { CommandTree } from "@app/commands";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import type { PageProps } from "@components/Pages/models/Pages";
import Path from "@core/FileProvider/Path/Path";
import { PageDataType } from "@core/RouterPath/logic/getPageDataByPathname";
import getShareDataFromRouterPath from "@core/RouterPath/logic/getShareDataFromRouterPath";
import type {
	ArticlePageDataParams,
	HomePageDataParams,
	NotFoundCatalogParams,
	PageDataParams,
} from "@core/SitePresenter/types/PageDataParams";
import homeSections from "@core/utils/homeSections";
import { resolvePageDataByPathname } from "@ext/enterprise/pathname/resolvePageDataByPathname";
import { getLinkOrganizationToSwitch } from "@ext/enterprise-cloud/logic/PageData/GesCloudPageData";
import getPartGitSourceDataByStorageName from "@ext/storage/logic/utils/getPartSourceDataByStorageName";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";

const getHomePageData = (commands: CommandTree, props: HomePageDataParams) => {
	return commands.page.getHomePageData.do(props);
};

const getArticlePageData = (commands: CommandTree, props: ArticlePageDataParams) => {
	return commands.page.getArticlePageData.do(props);
};

const getNotFoundCatalog = (commands: CommandTree, props: NotFoundCatalogParams) => {
	return commands.page.getCatalogNotFoundData.do(props);
};

const resolvePageData = async (
	commands: CommandTree,
	wm: WorkspaceManager,
	props: PageDataParams,
): Promise<PageProps> => {
	const { path, ctx, options } = props;

	if (!path || path === "/" || homeSections.isHomeSectionPath(path)) {
		const { data, context } = await getHomePageData(commands, props);
		return { page: "home" as const, data, context };
	}

	const workspace = wm.maybeCurrent();

	const splittedPath = path.split("/").filter((x) => x);

	const env = getExecutingEnvironment();
	const isReadOnlyPlatform = env === "docportal" || env === "static" || env === "cli";
	if (isReadOnlyPlatform) {
		if (!workspace) {
			const { data, context } = await getHomePageData(commands, props);
			return { page: "home" as const, data, context };
		}
		const { data, context } = await getArticlePageData(commands, {
			ctx,
			path,
			pathname: path,
			options,
			exactArticle: props.exactArticle,
		});
		return {
			page: "article",
			data: { ...data, articleProps: { ...data.articleProps, requestedPath: path } },
			context,
		};
	}

	// Checked before the catalog lookup: a same-named catalog of the current organization must not answer the link.
	const linkOrganizationId = props.linkHost && (await getLinkOrganizationToSwitch(props.linkHost, splittedPath, wm));
	if (linkOrganizationId) {
		const { data, context } = await getHomePageData(commands, props);
		return { page: "home" as const, data, context: { ...context, gesCloudLinkOrganizationId: linkOrganizationId } };
	}

	const { pageData, pathnameData } = await resolvePageDataByPathname(splittedPath, wm);
	const { type: pageDataType, itemLogicPath } = pageData;

	const data =
		pageDataType === PageDataType.notFound
			? await getArticlePageData(commands, {
					ctx,
					options: { ...options },
					path: pathnameData.itemLogicPath.join("/"),
					exactArticle: props.exactArticle,
				})
			: null;

	if (data) {
		return { page: "article" as const, ...data };
	}

	if (pageDataType === PageDataType.article) {
		const { data, context } = await getArticlePageData(commands, {
			path: itemLogicPath.join("/"),
			exactArticle: props.exactArticle,
			pathname: path,
			options: { ...options },
			ctx,
		});
		return { page: "article" as const, data, context };
	}
	if (pageDataType === PageDataType.notFound) {
		const { data, context } = await getNotFoundCatalog(commands, {
			path: Path.join(...pathnameData.itemLogicPath),
			ctx,
		});
		return { page: "article" as const, data, context };
	}
	if (pageDataType === PageDataType.home) {
		const { sourceType } = getPartGitSourceDataByStorageName(pathnameData.sourceName);
		const shareData = getShareDataFromRouterPath(pathnameData, sourceType);
		const { context, data } = await getHomePageData(commands, props);
		return { page: "home" as const, data, context: { ...context, shareData } };
	}
};

export default resolvePageData;
