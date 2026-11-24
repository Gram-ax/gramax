import ArticleFooter from "@components/Article/ArticleFooter";
import ArticlePreview from "@components/Article/ArticlePreview";
import ArticleWithPreviewArticle from "@components/ArticlePage/ArticleWithPreviewArticle";
import ArticleBreadcrumb from "@components/Breadcrumbs/ArticleBreadcrumb";
import Welcome from "@components/Welcome";
import type { ArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import useShowMainLangContentPreview from "@core-ui/hooks/useShowMainLangContentPreview";
import { useItemLinks } from "@core-ui/stores/ItemLinksStore/ItemLinksStore.provider";
import ArticleErrorHandler from "@ext/errorHandlers/client/components/ArticleErrorHandler";
import ArticleLetGo from "@ext/git/core/GitConflict/components/ArticleLetGo";
import ArticleMoveDiffLine from "@ext/git/core/GitConflict/components/ArticleMoveDiffLine";
import ArticlePlacementDiffLine from "@ext/git/core/GitConflict/components/ArticlePlacementDiffLine";
import ArticleSettingsConflict from "@ext/git/core/GitConflict/components/ArticleSettingsConflict";
import { useEffect } from "react";
import Article from "../Article/Article";

const ArticlePage = ({ data }: { data: ArticlePageData }) => {
	const { clear } = ResourceService.value;
	const isShowMainLangContentPreview = useShowMainLangContentPreview();
	const itemLinks = useItemLinks();

	// Mounting is the article change: the view is keyed by the article, and a rename keeps both.
	// biome-ignore lint/correctness/useExhaustiveDependencies: expected
	useEffect(() => clear(), []);

	if (data.articleProps.welcome) return <Welcome data={data} />;
	return (
		<div className="flex flex-col h-fit min-h-dvh sm:h-full sm:min-h-0">
			<ArticleErrorHandler resetKey={`${data.articleProps.logicPath}:${data.mode}`}>
				<ArticleBreadcrumb
					hasPreview={isShowMainLangContentPreview}
					itemLinks={itemLinks}
					showActions={data.mode !== "markdown"}
				/>
				<ArticleMoveDiffLine />
				<ArticlePlacementDiffLine />
				<ArticleSettingsConflict />
				<ArticleLetGo>
					<ArticleWithPreviewArticle
						mainArticle={<Article data={data} />}
						previewArticle={
							isShowMainLangContentPreview && <ArticlePreview logicPath={data.articleProps.logicPath} />
						}
					/>
				</ArticleLetGo>
				<ArticleFooter isReadMode={data.mode === "read"} />
			</ArticleErrorHandler>
		</div>
	);
};

export default ArticlePage;
