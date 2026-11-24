import OpenGraph from "@components/OpenGraph/OpenGraph";
import type { PageProps } from "@components/Pages/models/Pages";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { ARTICLE_WIDTH_BOOTSTRAP_SCRIPT } from "@core-ui/ContextServices/ArticleWidth/ArticleWidthStore";
import { LEFT_SIDEBAR_BOOTSTRAP_SCRIPT } from "@core-ui/ContextServices/Sidebars/leftSidebarBootstrap";
import getPageLanguage from "@core-ui/getPageLanguage";
import getPageTitle from "@core-ui/getPageTitle";
import { CacheProvider } from "@emotion/react";
import { getCurrentLanguage } from "@ext/localization/locale/translate";
import { renderToString } from "react-dom/server";
// Embedded into the server bundle, so the image needs no `core/` next to `dist`.
import baseCSS from "../../../../core/styles/base.css" with { type: "text" };
import themesCSS from "../../../../core/styles/themes.css" with { type: "text" };
import varsCSS from "../../../../core/styles/vars.css" with { type: "text" };
import { Admin } from "../../client/components/Admin";
import { App } from "../../client/components/App";
import { resolveUiLanguage } from "../../shared/uiLanguage";
import { getSsrTheme } from "./getSsrTheme";
import styles from "./styled";

const safeJsonInScript = (value: unknown): string => JSON.stringify(value).replace(/</g, "\\u003c");

const getRenderedHtml = (component: React.ReactNode) => {
	const appHtml = renderToString(<CacheProvider value={styles.cache}>{component}</CacheProvider>);
	const chunks = styles.extractCriticalToChunks(appHtml);
	const styleTags = styles.constructStyleTagsFromChunks(chunks);

	return { appHtml, styleTags };
};

const getOpenGraphTags = (data: PageProps) => {
	return data.page === "article" && data.data.mode === "read"
		? renderToString(
				<OpenGraph
					basePath={data.context.conf.basePath ?? ""}
					domain={data.context.domain}
					openGraphData={data.data.openGraphData}
				/>,
			)
		: "";
};

const getSeoTags = (data: PageProps) => {
	const description = data.page === "article" && data.data.mode === "read" && data.data.openGraphData?.description;
	return description ? renderToString(<meta content={description} name="description" />) : "";
};

export function renderHtml(isAdmin: boolean, data: PageProps, cookieHeader?: string) {
	const theme = getSsrTheme(cookieHeader, data.context.settings?.general?.theme);
	const basePath = data.context.conf.basePath ?? "";
	const apiUrlCreator = new ApiUrlCreator(basePath);
	const customStyleAssetLink = apiUrlCreator.getCustomStyleAsset().toString();

	const { appHtml, styleTags } = getRenderedHtml(isAdmin ? <Admin data={data} /> : <App initialData={data} />);
	const openGraphTags = getOpenGraphTags(data);
	const seoTags = getSeoTags(data);

	return `<!doctype html>
<html lang="${getPageLanguage(data)}" class=${theme} data-left-sidebar-pinned="true">
  <head>
    <title>${isAdmin ? "Admin" : getPageTitle(data)}</title>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
	<script>${LEFT_SIDEBAR_BOOTSTRAP_SCRIPT}</script>
	<script>${ARTICLE_WIDTH_BOOTSTRAP_SCRIPT}</script>
    <link rel="icon" href="${basePath}/assets/favicon.ico" />
    ${openGraphTags}
    ${seoTags}
    <style>${varsCSS}</style>
    <style>${baseCSS}</style>
    <style>${themesCSS}</style>
    <link rel="stylesheet" href="${basePath}/assets/index.css" />
    <link rel="stylesheet" href="${basePath}/assets/tailwind.css" />
    <link rel="stylesheet" href="${basePath}/assets/${isAdmin ? "Admin" : "index"}.css" />
    ${styleTags}
    <link href=${customStyleAssetLink} id="custom-style-link" rel="stylesheet" />
  </head>
  <body data-theme=${theme} id="custom-style">
    <div id="root">${appHtml}</div>
  </body>
  <script>
    window.__BASE_PATH__ = ${safeJsonInScript(basePath)};
    window.initialData = {
      data: JSON.parse(${safeJsonInScript(JSON.stringify(data))}),
      uiLanguage: ${safeJsonInScript(resolveUiLanguage(getCurrentLanguage()))},
    };
  </script>
  <script type="module" src="${basePath}/assets/${isAdmin ? "Admin" : "index"}.js"></script>
</html>`;
}
