import { isScrollingDiagramSvg } from "@ext/markdown/elements/diagrams/diagrams/mermaid/native/isNativeDiagramSvg";

interface DiagramSizing {
	scale?: number;
	ownWidth?: number;
	float?: string;
	isFull?: boolean;
}

// Only a diagram wider than the column and standing in it alone keeps its text size and scrolls in the article's
// width: one that fits, one sized with the handle, or one beside the text is scaled as any picture.
const keepsDiagramTextSize = (data: unknown, { scale, ownWidth, float, isFull }: DiagramSizing): boolean =>
	isScrollingDiagramSvg(data) && !isFull && !scale && !ownWidth && !float;

export default keepsDiagramTextSize;
