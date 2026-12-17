import { cn } from "@core-ui/utils/cn";
import { CHART_COLORS } from "@ui-kit/Chart/colors";
import { TableCell } from "@ui-kit/Table";
import type { ReactNode } from "react";

interface HeatCellProps {
	mix: number;
	children: ReactNode;
	align?: "center" | "right";
}

export const HeatCell = ({ mix, children, align = "center" }: HeatCellProps) => (
	<TableCell
		className={cn("tabular-nums", align === "right" ? "text-right" : "text-center")}
		style={{
			backgroundColor: mix > 0 ? `color-mix(in oklab, ${CHART_COLORS.blue} ${mix}%, transparent)` : undefined,
		}}
	>
		{children}
	</TableCell>
);
