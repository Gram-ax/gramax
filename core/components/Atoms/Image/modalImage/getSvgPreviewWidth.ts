import { getSvgViewBoxSize } from "@components/Atoms/Image/modalImage/getSvgAspectRatio";

// The room a drawing has between the buttons above it and its title below.
const MAX_WIDTH = "92dvw";
const MAX_HEIGHT_DVH = 84;
// Larger than in an article, and still a drawing to read: a small one does not blow up to the whole window.
const ZOOM = 1.5;

// A preview enlarges a drawing as far as the window allows, and keeps it as wide as it was in the article even if it no
// longer fits the window's height. Only a drawing wider than the window itself gets narrower: its whole is what the
// article, scrolling it, could not show.
const getSvgPreviewWidth = (svg?: string, openedWidth?: number): string | undefined => {
	const size = getSvgViewBoxSize(svg);
	if (!size) return undefined;

	const fit = `min(${MAX_WIDTH}, ${(MAX_HEIGHT_DVH * size.width) / size.height}dvh, ${size.width * ZOOM}px)`;
	return openedWidth ? `max(${fit}, min(${openedWidth}px, ${MAX_WIDTH}))` : fit;
};

export default getSvgPreviewWidth;
