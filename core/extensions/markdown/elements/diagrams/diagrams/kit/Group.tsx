import { cn } from "@core-ui/utils/cn";
import type { ReactNode, SVGProps } from "react";
import type { ShapeStyle } from "./Card";
import type { Box } from "./geometry";
import { GROUP } from "./tokens";

interface GroupProps extends Box, ShapeStyle, Omit<SVGProps<SVGGElement>, keyof Box> {
	frame?: boolean;
	children?: ReactNode;
}

const Group = ({ x, y, width, height, frame, tone, dashed, thick, children, ...rest }: GroupProps) => (
	<g {...rest}>
		<rect
			className={cn(
				frame ? "gx-frame" : "gx-group",
				tone && `gx-tone-${tone}`,
				dashed && "gx-dashed",
				thick && "gx-thick",
			)}
			height={height}
			rx={GROUP.radius}
			width={width}
			x={x}
			y={y}
		/>
		{children}
	</g>
);

export default Group;
