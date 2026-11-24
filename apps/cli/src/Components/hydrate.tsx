import type { AppConfig } from "@app/config/AppConfig";
import type Application from "@app/types/Application";
import getApp from "@app/web/app";
import getCommands from "@app/web/commands";
import type { PageProps } from "@components/Pages/models/Pages";
import type Query from "@core/Api/Query";
import { parserQuery } from "@core/Api/Query";
import Path from "@core/FileProvider/Path/Path";
import BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import CustomArticlePresenter from "@core/SitePresenter/CustomArticlePresenter";
import type { HomePageData } from "@core/SitePresenter/SitePresenter";
import getPageTitle from "@core-ui/getPageTitle";
import AppError from "@ext/errorHandlers/client/components/AppError";
import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import { useApplyTheme } from "@ext/Theme/utils";
import { setFeatureList } from "@ext/toggleFeatures/features";
import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Router } from "wouter";
import Gramax, { type GramaxData } from "../../../web/src/Gramax";
import useLocation from "../../../web/src/logic/Api/useLocation";
import { type ExtendedWindow, InitialDataKeys } from "../../src/logic/initialDataUtils/types";
import type { InitialData } from "../logic/ArticleTypes";
import { getCatalogNameFromInitialData } from "../logic/initialDataUtils/getCatalogName";
import { getVersionPrefix } from "../logic/initialDataUtils/getVersionPrefix";
// biome-ignore lint/style/noRestrictedImports: CSS-only import for theme variables
import "ics-ui-kit/theme.css";
import "../../../../core/ui-kit/index.css";
import "../../../../core/styles/main.css";
import "../../../../core/styles/chain-icon.css";

if (window.location.hash && window.location.pathname.length > 1 && window.location.pathname.endsWith("/")) {
	const newPath = window.location.pathname.slice(0, -1);
	const newUrl = newPath + window.location.search + window.location.hash;
	window.history.replaceState(null, "", newUrl);
}

const initialData: InitialData = (window as ExtendedWindow)[InitialDataKeys.DATA];
const catalogName = getCatalogNameFromInitialData();
const handle404 = async () => {
	if (initialData.context.isArticle && initialData.data?.articlePageData?.articleProps?.errorCode === 404) {
		const article404 = new CustomArticlePresenter().getArticle("Article404", {
			pathname: window.location.pathname,
		});
		initialData.data.articlePageData.content = JSON.stringify(
			(await new MarkdownParser().parse(await article404.getContent())).renderTree,
		);
		initialData.data.articlePageData.articleProps.title = article404.getTitle();
	}
};

// `<base>` is the root of the deployment, where the assets shared by every site live. The router
// runs under the site's own directory, so a version site routes `/docs/article` exactly as the
// unversioned one does.
const getBasePath = () => {
	const basePath = new Path(new URL(document.baseURI).pathname).join(new Path(getVersionPrefix()));
	return basePath.value === "/" ? Path.empty : basePath;
};
global.config = (window as ExtendedWindow)[InitialDataKeys.CONFIG];
setFeatureList();
(global.config as AppConfig).paths = {
	base: getBasePath(),
	data: new Path(`/${catalogName}`),
	default: new Path("/"),
	root: new Path("/"),
};

const onAppInit = (app: Application) => {
	const workspace = app.wm.current();
	workspace.getContextlessCatalog(catalogName);
};

const promisedApp: Promise<Application> = (async () => {
	const app = await getApp();
	onAppInit(app);
	return app;
})();

const getData = async (route: string, query: Query) => {
	const app = await promisedApp;
	const commands = getCommands(app);
	const language = RouterPathProvider.parsePath(route).language;
	const ctx = await app.contextFactory.fromWeb({
		language,
		query,
	});
	const data = await commands.page.getPageData.do({ ctx, path: route, options: { mode: "read" } });
	return withBuiltVersions(data);
};

/**
 * The version list, the version being read and the branch name are answers from the build, which had
 * git; the browser has neither git nor the resolver, so recomputing page data on an in-site navigation
 * answers `null` for all three and the version dropdown disappears until the reader reloads. Nothing
 * about them changes while a site is being read — switching versions opens the neighbouring site as a
 * new document — so the build's own answer carries forward.
 */
const withBuiltVersions = (data: PageProps): PageProps => {
	if (data.page !== "article") return data;

	const built = initialData.data?.catalogProps;
	const props = data.data?.catalogProps;
	if (!built || !props) return data;

	props.versions ??= built.versions;
	props.resolvedVersions ??= built.resolvedVersions;
	props.resolvedVersion ??= built.resolvedVersion;
	props.currentBranch ??= built.currentBranch;

	return data;
};

const removeBasePath = (path: string) => {
	const basePath = (global.config as AppConfig).paths.base.value;
	return path.startsWith(basePath) ? path.slice(basePath.length) : path;
};

/**
 * The site has no git to read another version of its catalog from, and a route into one
 * (`/docs:release-1.0/...`, a saved link or an older bundle's version switch) is answered with this site's page.
 */
const toSiteRoute = (route: string): string => {
	const segments = route.split("/");
	const index = segments.findIndex(Boolean);
	const segment = segments[index];
	const isOtherVersion =
		index !== -1 &&
		segment !== catalogName &&
		BaseCatalog.parseName(segment).name === BaseCatalog.parseName(catalogName).name;
	if (!isOtherVersion) return route;

	segments[index] = catalogName;
	return segments.join("/");
};

const Component = () => {
	useApplyTheme();

	const isFirstRender = useRef(true);
	const [path, setLocation, query] = useLocation();
	const [data, setData] = useState<GramaxData>(
		initialData.context.isArticle
			? {
					path,
					page: "article",
					data: {
						...initialData.data.articlePageData,
						catalogProps: initialData.data.catalogProps,
						openGraphData: null,
					},
					context: initialData.context,
				}
			: {
					path,
					page: "home",
					data: initialData.data as unknown as HomePageData,
					context: initialData.context,
				},
	);
	const [error, setError] = useState<DefaultError>();

	const refresh = useCallback(async () => {
		try {
			const cleanPath = removeBasePath(path);
			const siteRoute = toSiteRoute(cleanPath);
			if (siteRoute !== cleanPath) {
				// The page shown came for the version route; the route replacing it loads its own.
				isFirstRender.current = false;
				return setLocation(path.replace(cleanPath, siteRoute), { replace: true });
			}
			if (isFirstRender.current) {
				isFirstRender.current = false;
				return;
			}
			if (!cleanPath || cleanPath === "/" || !initialData.context.isArticle) return window.location.reload();

			const data = await getData(cleanPath, parserQuery(query));
			setData({ path, ...data });
		} catch (err) {
			console.error(err);
			setError(err);
		}
	}, [path, query, setLocation]);

	useEffect(() => {
		document.title = getPageTitle(data);
	}, [data]);

	useEffect(() => void refresh(), [refresh]);

	if (error) return <AppError error={error} />;

	return (
		<Router base={(global.config as AppConfig).paths.base.value} hook={() => [data.path, setLocation]}>
			<Gramax data={data} platform="static" refresh={refresh} setData={() => {}} viewKey={data.path} />
		</Router>
	);
};

const root = createRoot(document.getElementById("root"));

void handle404().then(() => root.render(<Component />));
