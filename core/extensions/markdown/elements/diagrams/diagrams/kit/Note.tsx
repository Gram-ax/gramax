import type { Box } from "./geometry";
import { textWidth } from "./Label";
import type { MeasureText } from "./measureText";
import TextLines, { type TextLine } from "./TextLines";
import { LINE_HEIGHT, NOTE } from "./tokens";

/** The side of what a note is about: its bottom corner on that side is sharp. */
export type NoteSide = "left" | "right";

export const noteSize = (lines: readonly TextLine[], measure: MeasureText) => ({
	width: textWidth(lines, measure) + 2 * NOTE.padding.x,
	height: lines.length * LINE_HEIGHT.label + 2 * NOTE.padding.y,
});

export const bubblePath = ({ x, y, width, height }: Box, about: NoteSide) => {
	const r = Math.min(NOTE.radius, height / 2, width / 2);
	const right = x + width;
	const bottom = y + height;
	const arc = (toX: number, toY: number) => `A${r} ${r} 0 0 1 ${toX} ${toY}`;
	const bottomRight = about === "right" ? `V${bottom}` : `V${bottom - r}${arc(right - r, bottom)}`;
	const bottomLeft = about === "left" ? `H${x}` : `H${x + r}${arc(x, bottom - r)}`;
	return `M${x + r} ${y}H${right - r}${arc(right, y + r)}${bottomRight}${bottomLeft}V${y + r}${arc(x + r, y)}Z`;
};

const Note = ({ x, y, width, height, lines, about }: Box & { lines: readonly TextLine[]; about: NoteSide }) => (
	<g>
		<path className="gx-note" d={bubblePath({ x, y, width, height }, about)} />
		<TextLines
			className="gx-text-label"
			lineHeight={LINE_HEIGHT.label}
			lines={lines}
			x={x + width / 2}
			y={y + height / 2}
		/>
	</g>
);

export default Note;
