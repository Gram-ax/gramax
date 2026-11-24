import { AllowedOriginsMiddleware } from "@core/Api/middleware/AllowedOriginsMiddleware";
import { HttpMethodsMiddleware } from "@core/Api/middleware/HttpMethodsMiddleware";
import { MainMiddleware } from "@core/Api/middleware/MainMiddleware";
import { TokenValidationMiddleware } from "@core/Api/middleware/TokenValidationMiddleware";
import ExceptionsResponse from "@ext/publicApi/ExceptionsResponse";
import runMiddlewares from "../../logic/runMiddlewares";
import type ServerContext from "../../types/ServerContext";
import articleHtml from "./articleHtml";
import articleResource from "./articleResource";
import catalogNavigation from "./catalogNavigation";
import catalogs from "./catalogs";
import homeLogo from "./homeLogo";
import {
	ARTICLE_HTML,
	ARTICLE_RESOURCE,
	CATALOG_NAVIGATION,
	CATALOGS,
	HOME_LOGO,
	USER_TOKEN,
	WEBHOOK,
	WEBHOOK_REFRESH,
} from "./routes";
import userToken from "./userToken";
import { webhook, webhookRefresh } from "./webhook/webhook";

const isDataRoute = (pathname: string) =>
	CATALOGS.test(pathname) ||
	CATALOG_NAVIGATION.test(pathname) ||
	ARTICLE_HTML.test(pathname) ||
	ARTICLE_RESOURCE.test(pathname);

const publicApi = async (serverContext: ServerContext) => {
	const { path } = serverContext;
	if (!isPublicApiRoute(path.pathname)) return;

	// The chain of apps/next/pages/api/catalogs: only the routes that read data answer to browsers of other origins.
	const middlewares = isDataRoute(path.pathname)
		? [
				new MainMiddleware(),
				new AllowedOriginsMiddleware(),
				new HttpMethodsMiddleware(),
				new TokenValidationMiddleware(),
			]
		: [new MainMiddleware(), new TokenValidationMiddleware()];

	return runMiddlewares(serverContext, middlewares, () => route(serverContext));
};

const isPublicApiRoute = (pathname: string) =>
	[WEBHOOK, HOME_LOGO, USER_TOKEN, CATALOGS, CATALOG_NAVIGATION, ARTICLE_HTML, ARTICLE_RESOURCE].some((route) =>
		route.test(pathname),
	) || WEBHOOK_REFRESH.test(pathname);

const route = async (serverContext: ServerContext) => {
	const { req, res, path, app, commands } = serverContext;
	const { parserContextFactory, parser, sitePresenterFactory, wm, contextFactory, ticketManager } = app;

	const ctx = await contextFactory.fromNode({ req, res });
	const workspace = wm.current();
	const sitePresenter = sitePresenterFactory.fromContext(ctx);
	const exceptionsResponse = new ExceptionsResponse(res, ctx);

	if (WEBHOOK.test(path.pathname)) {
		return webhook(req, workspace, { logger: app.logger });
	}
	const refreshMatch = path.pathname.match(WEBHOOK_REFRESH);
	if (refreshMatch) {
		return webhookRefresh(req, workspace, decodeURIComponent(refreshMatch[1]));
	}
	if (HOME_LOGO.test(path.pathname)) {
		return homeLogo(req, commands);
	}
	if (USER_TOKEN.test(path.pathname)) {
		return userToken(ctx, req, ticketManager);
	}
	if (CATALOGS.test(path.pathname)) {
		return catalogs(req, sitePresenter, workspace);
	}
	const navigationMatch = path.pathname.match(CATALOG_NAVIGATION);
	if (navigationMatch) {
		const [, catalogName] = navigationMatch;
		return catalogNavigation(req, res, sitePresenter, exceptionsResponse, catalogName);
	}
	const articleHtmlMatch = path.pathname.match(ARTICLE_HTML);
	if (articleHtmlMatch) {
		const [, catalogName, articleId] = articleHtmlMatch;
		return articleHtml(
			ctx,
			req,
			res,
			sitePresenter,
			exceptionsResponse,
			parser,
			parserContextFactory,
			catalogName,
			decodeURIComponent(articleId),
		);
	}
	const articleResourceMatch = path.pathname.match(ARTICLE_RESOURCE);
	if (articleResourceMatch) {
		const [, catalogName, articleId, resourcePath] = articleResourceMatch;
		return articleResource(
			ctx,
			req,
			res,
			sitePresenter,
			exceptionsResponse,
			commands,
			catalogName,
			decodeURIComponent(articleId),
			decodeURIComponent(resourcePath),
		);
	}
};

export default publicApi;
