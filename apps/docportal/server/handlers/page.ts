import type { PageProps } from "@components/Pages/models/Pages";
import Path from "@core/FileProvider/Path/Path";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import lucideIcons from "@dynamicImports/lucide-icons";
import { acceptLanguageToUiLanguage, overriddenLanguage } from "@ext/localization/core/model/Language";
import { getByPath } from "@ext/settings/logic/schemaUtils";
import { prependBasePath } from "../../client/logic/basePath";
import { resolveUiLanguage, toUiLanguage } from "../../shared/uiLanguage";
import { getAliasRedirect } from "../logic/aliasRedirect";
import { getNodeQuery } from "../logic/pageQueryUtils";
import { readSettingsCookie } from "../logic/readSettingsCookie";
import { renderHtml } from "../ssr/ssr";
import type ServerContext from "../types/ServerContext";
import withContext from "../utils/withContext";

const UI_LANGUAGE_HEADER = "x-gramax-ui-language";

const getPageUiLanguage = (headers: Record<string, string>) =>
	toUiLanguage(headers[UI_LANGUAGE_HEADER]) ??
	toUiLanguage(getByPath<unknown>(readSettingsCookie(headers.cookie), "general.language")) ??
	toUiLanguage(overriddenLanguage) ??
	resolveUiLanguage(acceptLanguageToUiLanguage(headers["accept-language"]));

const isNaturalPath = (path: string) => {
	const newPath = new Path(path);
	return newPath.extension === null;
};

const getDataFromPath = async (path: string) => {
	if (!isNaturalPath(path)) {
		return {
			catalogName: null,
			articlePath: null,
			logicPath: null,
			fullPath: null,
		};
	}

	const splittedPath = path.split("/").filter((x) => x);

	const catalogName = splittedPath[0];
	const articlePath = splittedPath.slice(1).join("/");
	const logicPath = RouterPathProvider.getLogicPath(path);

	return {
		catalogName,
		articlePath,
		logicPath,
		fullPath: path.slice(1),
	};
};

const page = async (serverContext: ServerContext) => {
	const { path, req, res, app, commands } = serverContext;

	try {
		const { fullPath } = await getDataFromPath(path.pathname);
		if (!fullPath && path.pathname !== "/") return;
		const isAdmin = path.pathname === "/admin" || path.pathname === "/admin/";

		const nodeQuery = getNodeQuery(Object.fromEntries(path.searchParams), path.pathname);
		req.headers[UI_LANGUAGE_HEADER] = getPageUiLanguage(req.headers);
		const ctx = await app.contextFactory.fromNode({ req, res, query: nodeQuery });
		const data: PageProps = await withContext(ctx, () =>
			commands.page.getPageData.do({
				path: fullPath,
				ctx,
				options: { mode: "read" },
				exactArticle: path.searchParams.get("exactArticle") === "true",
			}),
		);

		const articleProps = data?.page === "article" ? data.data.articleProps : undefined;
		const aliasRedirect = getAliasRedirect(articleProps, path.searchParams);
		if (aliasRedirect)
			return res.mergeInto(
				new Response(null, {
					status: aliasRedirect.statusCode,
					headers: {
						Location: prependBasePath(aliasRedirect.destination),
						"Cache-Control": "no-store",
					},
				}),
			);

		await lucideIcons();
		const html = withContext(ctx, () => renderHtml(isAdmin, data, req.headers.cookie));
		// The admin page is drawn over the page data of `/admin`, which finds no catalog of that name.
		const status = isAdmin ? 200 : articleProps?.errorCode || 200;
		return res.mergeInto(new Response(html, { status, headers: { "Content-Type": "text/html" } }));
	} catch (error) {
		console.error("Page render error:", error);
		return res.mergeInto(
			new Response(JSON.stringify({ error }), {
				status: 500,
				headers: { "Content-Type": "application/json" },
			}),
		);
	}
};

export default page;
