import getAdjustedSize from "@core-ui/utils/getAdjustedSize";

// `.diagram-background` in article.css: the picture sits inside this padding.
const CARD_PADDING_EM = 0.8;

interface DiagramSkeletonSizeOptions {
	width: number;
	height: number;
	scale?: number | string;
	columnWidth: number;
	fillsColumn: boolean;
	fontSize: number;
}

/**
 * The skeleton stands in for the whole diagram card, not for the bare picture: the card is the picture
 * plus its padding, and a card without a saved scale either spans the column or hugs the picture.
 */
const getDiagramSkeletonSize = (options: DiagramSkeletonSizeOptions): { width: number; height: number } => {
	const { width, height, scale, columnWidth, fillsColumn, fontSize } = options;
	const padding = 2 * CARD_PADDING_EM * fontSize;

	const card = scale
		? getAdjustedSize(width, height, columnWidth, scale).width
		: fillsColumn
			? columnWidth
			: Math.min(width + padding, columnWidth);
	const picture = scale ? card - padding : Math.min(width, card - padding);

	return { width: card, height: (picture * height) / width + padding };
};

export default getDiagramSkeletonSize;
