import { DIAGRAM_FONT_FAMILY, type DiagramFont } from "./tokens";

const AVERAGE_GLYPH_WIDTH = 0.6;

export type MeasureText = (text: string, font: DiagramFont) => number;

// Without a canvas (a test, a worker) the width is an average glyph's.
const createMeasureText = (): MeasureText => {
	const context = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
	if (!context) return (text, { size }) => text.length * size * AVERAGE_GLYPH_WIDTH;
	return (text, { size, weight }) => {
		context.font = `${weight} ${size}px ${DIAGRAM_FONT_FAMILY}`;
		return context.measureText(text).width;
	};
};

export default createMeasureText;
