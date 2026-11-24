import { BOLD_WEIGHT, SMALL_SCALE, TEXT_DY } from "./tokens";

export interface TextRun {
	text: string;
	bold?: boolean;
	italic?: boolean;
	small?: boolean;
}

export type TextLine = string | readonly TextRun[];

export type TextAnchor = "start" | "middle" | "end";

const runs = (line: TextLine): readonly TextRun[] => (typeof line === "string" ? [{ text: line }] : line);

const withOffsets = (line: readonly TextRun[]) => {
	let offset = 0;
	return line.map((run) => {
		const part = { run, offset };
		offset += run.text.length;
		return part;
	});
};

interface TextLinesProps {
	lines: readonly TextLine[];
	x: number;
	y: number;
	lineHeight: number;
	anchor?: TextAnchor;
	className: string;
}

const TextLines = ({ lines, x, y, lineHeight, anchor = "middle", className }: TextLinesProps) => {
	const first = y - ((lines.length - 1) * lineHeight) / 2;
	return (
		<text className={className} textAnchor={anchor}>
			{lines.map((line, index) => {
				const lineY = first + index * lineHeight;
				return (
					<tspan dy={TEXT_DY} key={lineY} x={x} y={lineY}>
						{withOffsets(runs(line)).map(({ run, offset }) => (
							<tspan
								fontSize={run.small ? `${SMALL_SCALE}em` : undefined}
								fontStyle={run.italic ? "italic" : undefined}
								fontWeight={run.bold ? BOLD_WEIGHT : undefined}
								key={offset}
							>
								{run.text}
							</tspan>
						))}
					</tspan>
				);
			})}
		</text>
	);
};

export default TextLines;
