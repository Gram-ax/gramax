import { cn } from "@core-ui/utils/cn";
import type { ReactNode, SVGProps } from "react";
import { type Box, cylinderPaths, type Point, questionPath } from "./geometry";
import { CYLINDER_CAP, DOUBLE_CIRCLE_GAP, NODE, SUBROUTINE_BAR, type Tone } from "./tokens";

export type CardShape = "rect" | "stadium" | "question" | "circle" | "doublecircle" | "cylinder" | "subroutine";

export interface ShapeStyle {
	tone?: Tone;
	/** Filled with the accent: the one thing that is going on now. */
	accent?: boolean;
	dashed?: boolean;
	thick?: boolean;
}

interface CardProps extends Box, ShapeStyle, Omit<SVGProps<SVGGElement>, keyof Box | "points"> {
	shape?: CardShape;
	points?: readonly Point[];
	radius?: number;
	children?: ReactNode;
}

export const cardTextCenter = (shape: CardShape, { x, y, width, height }: Box) => ({
	x: x + width / 2,
	y: y + height / 2 + (shape === "cylinder" ? CYLINDER_CAP : 0),
});

const Outline = ({ shape, points, radius, className, x, y, width, height }: CardProps & { className: string }) => {
	if (points) return <polygon className={className} points={points.map(([px, py]) => `${px},${py}`).join(" ")} />;
	switch (shape) {
		case "stadium":
			return <rect className={className} height={height} rx={height / 2} width={width} x={x} y={y} />;
		case "question":
			return <path className={className} d={questionPath({ x, y, width, height })} />;
		case "circle":
			return <circle className={className} cx={x + width / 2} cy={y + height / 2} r={width / 2} />;
		case "doublecircle":
			return (
				<>
					<circle className={className} cx={x + width / 2} cy={y + height / 2} r={width / 2} />
					<circle
						className={cn(className, "gx-card-rim")}
						cx={x + width / 2}
						cy={y + height / 2}
						r={width / 2 - DOUBLE_CIRCLE_GAP}
					/>
				</>
			);
		case "cylinder": {
			const { body, rim } = cylinderPaths({ x, y, width, height });
			return (
				<>
					<path className={className} d={body} />
					<path className={cn(className, "gx-card-rim")} d={rim} />
				</>
			);
		}
		case "subroutine":
			return (
				<>
					<rect className={className} height={height} rx={radius} width={width} x={x} y={y} />
					<path
						className={cn(className, "gx-card-rim")}
						d={`M${x + SUBROUTINE_BAR} ${y}V${y + height}M${x + width - SUBROUTINE_BAR} ${y}V${y + height}`}
					/>
				</>
			);
		default:
			return <rect className={className} height={height} rx={radius} width={width} x={x} y={y} />;
	}
};

const Card = ({
	x,
	y,
	width,
	height,
	shape = "rect",
	points,
	radius = NODE.radius,
	tone,
	accent,
	dashed,
	thick,
	children,
	...rest
}: CardProps) => (
	<g {...rest}>
		<Outline
			className={cn(
				"gx-card",
				tone && `gx-tone-${tone}`,
				accent && "gx-card-accent",
				dashed && "gx-dashed",
				thick && "gx-thick",
			)}
			height={height}
			points={points}
			radius={radius}
			shape={shape}
			width={width}
			x={x}
			y={y}
		/>
		{children}
	</g>
);

export default Card;
