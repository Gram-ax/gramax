import { useArticleContainerWidth } from "@components/Layouts/CatalogLayout/ArticleLayout/useArticleDimensions";
import getDiagramOwnWidth from "@ext/markdown/elements/diagrams/logic/getDiagramOwnWidth";
import { type RefObject, useCallback } from "react";

/**
 * The diagram's own width when it fits the column: the size handle starts from it, at the picture's edge. Undefined
 * when the diagram is wider than the column, or has no width of its own.
 */
const useOwnWidthInColumn = (data: unknown, containerRef: RefObject<HTMLElement>): number | undefined => {
	const getContainer = useCallback(() => {
		const component = containerRef.current;
		return component ? (component.closest("[data-resize-container]") ?? component).parentElement : null;
	}, [containerRef]);
	const columnWidth = useArticleContainerWidth(getContainer);
	const ownWidth = getDiagramOwnWidth(data);

	return ownWidth && columnWidth && ownWidth <= columnWidth ? ownWidth : undefined;
};

export default useOwnWidthInColumn;
