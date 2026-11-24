import type { ArticleDisputeResult } from "@app/commands/versionControl/mergeConflict/resolveArticleDispute";
import { useRouter } from "@core/Api/useRouter";
import FetchService from "@core-ui/ApiServices/FetchService";
import ArticlePropsService from "@core-ui/ContextServices/ArticleProps";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import ProseMirrorDiffLine from "@ext/git/core/Diff/components/ProseMirrorDiffLine";
import useArticlePathRect from "@ext/git/core/Diff/logic/hooks/useArticlePathRect";
import placementConflictLine from "@ext/git/core/Diff/logic/placementConflictLine";
import { useArticleConflict } from "@ext/git/core/GitConflict/components/articleConflictContext";
import type { GitConflictResolution } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import { useMemo } from "react";

const ArticlePlacementDiffLine = () => {
	const { data } = useArticleConflict();
	const articleProps = ArticlePropsService.value;
	const apiUrlCreator = useApiUrlCreator();
	const placement = data?.placement ?? null;
	const rect = useArticlePathRect(!!placement);
	const diffLine = useMemo(
		() => placementConflictLine(placement, data?.incomingCommit ?? null),
		[placement, data?.incomingCommit],
	);

	const router = useRouter();

	// The article moves at once; the page follows it, or it is left on a path with nothing there.
	const resolve = async (resolution: GitConflictResolution) => {
		if (resolution !== "mine" && resolution !== "incoming") return;
		const response = await FetchService.fetch<ArticleDisputeResult>(
			apiUrlCreator.resolveArticleDispute("placement", resolution),
		);
		const redirectTo = response.ok ? (await response.json()).redirectTo : null;
		if (redirectTo) await router.pushPath(redirectTo, undefined, { keepSticky: true });
	};

	if (!rect || !diffLine) return null;
	return (
		<ProseMirrorDiffLine
			articlePath={articleProps.ref.path}
			className="article-move-mark z-[2]"
			diffLine={diffLine}
			height={rect.height}
			left={rect.left}
			oldScope={null}
			onResolveConflict={(resolution) => void resolve(resolution)}
			top={rect.top}
		/>
	);
};

export default ArticlePlacementDiffLine;
