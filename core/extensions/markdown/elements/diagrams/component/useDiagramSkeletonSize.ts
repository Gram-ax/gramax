import { useArticleContainerWidth } from "@components/Layouts/CatalogLayout/ArticleLayout/useArticleDimensions";
import getDiagramSkeletonSize from "@ext/markdown/elements/diagrams/logic/getDiagramSkeletonSize";
import { type RefObject, useCallback, useLayoutEffect, useState } from "react";

interface UseDiagramSkeletonSizeOptions {
	width?: string;
	height?: string;
	scale?: number | string;
	fillsColumn: boolean;
	containerRef: RefObject<HTMLElement>;
}

export const useDiagramSkeletonSize = (options: UseDiagramSkeletonSizeOptions): { width: string; height: string } => {
	const { width, height, scale, fillsColumn, containerRef } = options;
	const [size, setSize] = useState<{ width: string; height: string }>(null);

	// The box ArticleComponentResizer scales the card against.
	const getContainer = useCallback(() => {
		const component = containerRef.current;
		return component ? (component.closest("[data-resize-container]") ?? component).parentElement : null;
	}, [containerRef]);
	const columnWidth = useArticleContainerWidth(getContainer);

	useLayoutEffect(() => {
		const component = containerRef.current;
		if (!width?.endsWith("px") || !height?.endsWith("px") || !component || !columnWidth) return;

		const fontSize = parseFloat(getComputedStyle(component).fontSize);
		const card = getDiagramSkeletonSize({
			width: parseFloat(width),
			height: parseFloat(height),
			scale,
			columnWidth,
			fillsColumn,
			fontSize,
		});
		setSize({ width: `${card.width}px`, height: `${card.height}px` });
	}, [width, height, scale, fillsColumn, columnWidth, containerRef]);

	return size;
};
