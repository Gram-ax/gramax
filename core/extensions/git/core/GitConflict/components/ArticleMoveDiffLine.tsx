import ArticlePropsService from "@core-ui/ContextServices/ArticleProps";
import ProseMirrorDiffLine from "@ext/git/core/Diff/components/ProseMirrorDiffLine";
import useArticlePathRect from "@ext/git/core/Diff/logic/hooks/useArticlePathRect";
import moveDiffLine from "@ext/git/core/Diff/logic/moveDiffLine";
import { useArticleConflict } from "@ext/git/core/GitConflict/components/articleConflictContext";
import { useMemo } from "react";

const ArticleMoveDiffLine = () => {
	const { data } = useArticleConflict();
	const articleProps = ArticlePropsService.value;
	const move = data?.move ?? null;
	const rect = useArticlePathRect(!!move);
	const diffLine = useMemo(() => moveDiffLine(move), [move]);

	if (!rect || !diffLine) return null;
	return (
		<ProseMirrorDiffLine
			articlePath={articleProps.ref.path}
			// Ordered by a class, not by `diff.css`: that sheet is loaded lazily by the diff views, and
			// the mark stands on an ordinary article page. The editor comes later in the document, so
			// without an order of its own it takes every click aimed at the mark.
			className="article-move-mark z-[2]"
			diffLine={diffLine}
			height={rect.height}
			left={rect.left}
			oldScope={null}
			top={rect.top}
		/>
	);
};

export default ArticleMoveDiffLine;
