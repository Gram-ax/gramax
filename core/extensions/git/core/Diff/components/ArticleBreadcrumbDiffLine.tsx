import ArticlePropsService from "@core-ui/ContextServices/ArticleProps";
import ProseMirrorDiffLine from "@ext/git/core/Diff/components/ProseMirrorDiffLine";
import { useSideBarData } from "@ext/git/core/Diff/components/store/DiffViewModeStore";
import useArticlePathRect from "@ext/git/core/Diff/logic/hooks/useArticlePathRect";
import moveDiffLine from "@ext/git/core/Diff/logic/moveDiffLine";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { memo, useMemo } from "react";

export const ArticleBreadcrumbDiffLine = memo(() => {
	const sideBarData = useSideBarData();
	const articleProps = ArticlePropsService.value;
	const renamed = sideBarData?.data.status === FileStatus.rename;
	const rect = useArticlePathRect(renamed);

	const diffLine = useMemo(
		() =>
			moveDiffLine(
				renamed ? { oldPath: sideBarData.data.filePath.oldPath, path: sideBarData.data.filePath.path } : null,
			),
		[renamed, sideBarData],
	);

	if (!rect || !diffLine) return null;
	return (
		<ProseMirrorDiffLine
			articlePath={articleProps.ref.path}
			diffLine={diffLine}
			height={rect.height}
			left={rect.left}
			oldScope={null}
			top={rect.top}
		/>
	);
});
