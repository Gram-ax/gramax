import { cn } from "@core-ui/utils/cn";
import type { SVGProps } from "react";
import { type ArrowHeadKind, arrowHead, HEAD_TIP, type Point, roundedPath } from "./geometry";
import type { Tone } from "./tokens";

export type EdgeEnd = ArrowHeadKind | "none";

const Head = ({ kind, tip, from, tone }: { kind: EdgeEnd; tip: Point; from: Point; tone?: Tone }) => {
	if (kind === "none") return null;
	const { d, filled } = arrowHead(kind);
	const angle = (Math.atan2(tip[1] - from[1], tip[0] - from[0]) * 180) / Math.PI;
	return (
		<path
			className={cn(
				filled ? "gx-edge-head-filled" : "gx-edge-head",
				kind === "circle" && "gx-edge-head-circle",
				tone && `gx-edge-tone-${tone}`,
			)}
			d={d}
			transform={`translate(${tip[0]} ${tip[1]}) rotate(${angle}) translate(${-HEAD_TIP} ${-HEAD_TIP})`}
		/>
	);
};

// A filled head covers the end of its line: the line stops at the head's base, so its round cap does not poke out at the tip.
const FILLED_HEAD_LENGTH = 4.5;

const shorten = (from: Point, to: Point, by: number): Point => {
	const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
	if (length <= by) return to;
	return [to[0] - ((to[0] - from[0]) / length) * by, to[1] - ((to[1] - from[1]) / length) * by];
};

const linePoints = (points: readonly Point[], start: EdgeEnd, end: EdgeEnd) => {
	const line = [...points];
	const last = line.length - 1;
	if (end === "filled") line[last] = shorten(line[last - 1], line[last], FILLED_HEAD_LENGTH);
	if (start === "filled") line[0] = shorten(line[1], line[0], FILLED_HEAD_LENGTH);
	return line;
};

interface EdgeProps extends Omit<SVGProps<SVGGElement>, "end" | "points"> {
	points: readonly Point[];
	start?: EdgeEnd;
	end?: EdgeEnd;
	dashed?: boolean;
	thick?: boolean;
	strong?: boolean;
	tone?: Tone;
	arc?: number;
}

// A head is drawn as a path at its end, not as a `<marker>`: it takes the line's tone, and needs no id unique on the page.
const Edge = ({
	points,
	start = "none",
	end = "chevron",
	dashed,
	thick,
	strong,
	tone,
	arc,
	className,
	...rest
}: EdgeProps) => {
	if (points.length < 2) return null;
	return (
		<g {...rest} className={cn("gx-edge-group", strong && "gx-edge-strong", tone && "gx-edge-toned", className)}>
			<path
				className={cn("gx-edge", dashed && "gx-dashed", thick && "gx-thick", tone && `gx-edge-tone-${tone}`)}
				d={roundedPath(linePoints(points, start, end), arc)}
			/>
			<Head from={points[points.length - 2]} kind={end} tip={points[points.length - 1]} tone={tone} />
			<Head from={points[1]} kind={start} tip={points[0]} tone={tone} />
		</g>
	);
};

export default Edge;
