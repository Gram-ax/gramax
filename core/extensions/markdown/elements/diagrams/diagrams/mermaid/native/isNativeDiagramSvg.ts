const NATIVE_ROOT = /^<svg\b[^>]*\sdata-gx-diagram=/;

const isNativeDiagramSvg = (svg: unknown): boolean => typeof svg === "string" && NATIVE_ROOT.test(svg);

export default isNativeDiagramSvg;

const SCROLLING_ROOT = /^<svg\b[^>]*\sdata-gx-scroll=/;

// A diagram that keeps its text size and scrolls when it is wider than the column, instead of shrinking to it.
export const isScrollingDiagramSvg = (svg: unknown): boolean => typeof svg === "string" && SCROLLING_ROOT.test(svg);
