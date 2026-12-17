import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { ArticleDiscussion } from "@ext/enterprise/feedback/components/discussion/ArticleDiscussion";
import { CommentBoundary } from "@ext/enterprise/feedback/components/discussion/CommentBoundary";
import { RatingRow } from "@ext/enterprise/feedback/components/RatingRow";
import { isArticleCommentsOn, isArticleRatingOn } from "@ext/enterprise/feedback/logic/articleRating";

export const ArticleFeedback = () => {
	const enterprise = WorkspaceService.current()?.enterprise;
	const { resolvedVersion, portal } = useCatalogPropsStore(
		(state) => ({ resolvedVersion: state.data?.resolvedVersion, portal: state.data?.portal }),
		"shallow",
	);
	const articlePath = useArticlePropsStore((state) => state.data?.ref?.path);
	const visibility = { gesUrl: enterprise?.gesUrl, modules: enterprise?.modules, resolvedVersion, portal };
	const ratingOn = isArticleRatingOn(visibility);
	const commentsOn = isArticleCommentsOn(visibility);

	if (!ratingOn && !commentsOn) return null;

	const rating = ratingOn ? <RatingRow /> : null;

	return (
		<div className="pb-8 print:hidden" key={articlePath}>
			{commentsOn ? (
				<CommentBoundary fallback={rating}>
					<ArticleDiscussion placement="article" rating={rating} />
				</CommentBoundary>
			) : (
				rating
			)}
		</div>
	);
};
