import type { Box } from "./geometry";
import { labelRadius } from "./geometry";
import type { MeasureText } from "./measureText";
import TextLines, { type TextLine, type TextRun } from "./TextLines";
import { BOLD_WEIGHT, type DiagramFont, FONTS, LABEL, LINE_HEIGHT, SMALL_SCALE } from "./tokens";

export const runFont = (run: TextRun, font: DiagramFont): DiagramFont => ({
	size: run.small ? font.size * SMALL_SCALE : font.size,
	weight: run.bold ? BOLD_WEIGHT : font.weight,
});

export const lineWidth = (line: TextLine, measure: MeasureText, font: DiagramFont) =>
	typeof line === "string"
		? measure(line, font)
		: line.reduce((width, run) => width + measure(run.text, runFont(run, font)), 0);

export const textWidth = (lines: readonly TextLine[], measure: MeasureText, font: DiagramFont = FONTS.label) =>
	Math.ceil(Math.max(0, ...lines.map((line) => lineWidth(line, measure, font))));

export const labelSize = (
	lines: readonly TextLine[],
	measure: MeasureText,
	font: DiagramFont = FONTS.label,
	lineHeight = LINE_HEIGHT.label,
) => ({
	width: textWidth(lines, measure, font) + 2 * LABEL.padding.x,
	height: lines.length * lineHeight + 2 * LABEL.padding.y,
});

interface LabelProps extends Box {
	lines: readonly TextLine[];
	anchor?: "middle" | "start";
	danger?: boolean;
	keyword?: boolean;
	textClassName?: string;
	lineHeight?: number;
}

const Label = ({
	x,
	y,
	width,
	height,
	lines,
	anchor = "middle",
	danger,
	keyword,
	textClassName = danger ? "gx-text-danger" : keyword ? "gx-text-keyword" : "gx-text-label",
	lineHeight = LINE_HEIGHT.label,
}: LabelProps) => (
	<g>
		<rect
			className={danger ? "gx-label-danger" : keyword ? "gx-label-keyword" : "gx-label"}
			height={height}
			rx={labelRadius(height)}
			width={width}
			x={x}
			y={y}
		/>
		<TextLines
			anchor={anchor}
			className={textClassName}
			lineHeight={lineHeight}
			lines={lines}
			x={anchor === "middle" ? x + width / 2 : x + LABEL.padding.x}
			y={y + height / 2}
		/>
	</g>
);

export default Label;
