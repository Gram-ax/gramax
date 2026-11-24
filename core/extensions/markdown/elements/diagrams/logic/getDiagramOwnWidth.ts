import { isScrollingDiagramSvg } from "@ext/markdown/elements/diagrams/diagrams/mermaid/native/isNativeDiagramSvg";

const ROOT = /^<svg\b[^>]*>/;
const WIDTH = /\swidth="([\d.]+)"/;
const MAX_WIDTH = /\sstyle="[^"]*max-width:\s*([\d.]+)px/;

/**
 * The width a diagram is drawn at when nothing sizes it: a diagram that keeps its text size has it as its width, any
 * other, Gramax's or Mermaid's, as its max-width. Undefined for a picture that takes whatever width it is given.
 */
const getDiagramOwnWidth = (svg: unknown): number | undefined => {
	const root = typeof svg === "string" ? ROOT.exec(svg)?.[0] : undefined;
	if (!root) return undefined;
	const width = (isScrollingDiagramSvg(svg) ? WIDTH : MAX_WIDTH).exec(root)?.[1];
	return width ? Number(width) : undefined;
};

export default getDiagramOwnWidth;
