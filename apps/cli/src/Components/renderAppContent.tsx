import type PageDataContext from "@core/Context/PageDataContext";
import Path from "@core/FileProvider/Path/Path";
import type { ArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import createEmotionCache from "@emotion/cache";
import { CacheProvider } from "@emotion/react";
import { encodeUrlPath } from "@ext/versioning/encodeUrlPath";
import ReactDOMServer from "react-dom/server";
import { Router } from "wouter";
import Gramax from "../../../web/src/Gramax";

const convertEmotionStylesToString = (styles: Record<string, string>): string => {
	if (typeof window === "undefined") return "";
	const styleContent = Object.entries(styles)
		.map(([className, rules]) => `.${className}{${rules.replace(/\s+/g, " ")}}`)
		.join("");

	return `<style>${styleContent}</style>`;
};

// Links are rendered relative to `<base>`, the root of the build; a site written into its own
// directory there (`versions/<ref>`, see StaticSite) has them start from that directory.
export const renderAppContent = (data: ArticlePageData, context: PageDataContext, siteDir = Path.empty) => {
	const emotionCache = createEmotionCache({
		key: "css",
		prepend: true,
		container: undefined,
	});
	const body = ReactDOMServer.renderToString(
		<CacheProvider value={emotionCache}>
			<Router base={`./${encodeUrlPath(siteDir.value)}`} ssrPath={data.articleProps.logicPath}>
				<Gramax
					data={{
						page: "article",
						data,
						context,
						path: data.articleProps.logicPath,
					}}
					platform="cli"
					setData={() => {}}
					viewKey={data.articleProps.logicPath}
				/>
			</Router>
		</CacheProvider>,
	);
	return {
		body,
		styles: convertEmotionStylesToString(emotionCache.registered),
	};
};
