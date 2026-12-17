import type { RenderContent } from "@app/commands/article/features/getRenderContentByLogicPath";
import MiniArticle from "@components/Article/MiniArticle";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import ArticleTooltipService from "@core-ui/ContextServices/ArticleTooltip";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import ViewportIntersectionService from "@core-ui/ContextServices/ViewportIntersection";
import {
	ApiUrlCreatorStoreProvider,
	useApiUrlCreator,
} from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { QuestionsProvider } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { useEffect, useMemo, useState } from "react";

export type ArticlePreviewProps = {
	logicPath: string;
	className?: string;
};

const ArticlePreview = ({ logicPath, className }: ArticlePreviewProps) => {
	const apiUrlCreator = useApiUrlCreator();
	const pageProps = PageDataContextService.value;
	const { language, name } = useCatalogPropsStore(
		(state) => ({ language: state.data.language, name: state.data.name }),
		"shallow",
	);
	const [data, setData] = useState<RenderContent>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: it's ok
	useEffect(() => {
		void (async () => {
			if (!language || pageProps.language.content === language) return data && setData(null);
			const res = await FetchService.fetch<RenderContent>(
				apiUrlCreator.getArticleRenderDataByLogicPath(logicPath),
			);
			if (res.ok) setData(await res.json());
		})();
	}, [pageProps.language.content, language, logicPath]);

	const { basePath } = pageProps.conf;
	const articlePath = data?.articlePath;
	const newApiUrlCreator = useMemo(
		() => new ApiUrlCreator(basePath, name, articlePath),
		[basePath, name, articlePath],
	);

	if (!data) return;

	return (
		<div className={className}>
			<ApiUrlCreatorStoreProvider value={newApiUrlCreator}>
				<ViewportIntersectionService.Provider>
					<ResourceService.Provider>
						<ArticleTooltipService.Provider>
							<div className="article tooltip-size">
								<QuestionsProvider
									initialStateType="answering"
									path={data.articlePath ?? ""}
									questions={data.questions ?? {}}
								>
									<MiniArticle content={data.content} title={data.title} />
								</QuestionsProvider>
							</div>
						</ArticleTooltipService.Provider>
					</ResourceService.Provider>
				</ViewportIntersectionService.Provider>
			</ApiUrlCreatorStoreProvider>
		</div>
	);
};

export default ArticlePreview;
