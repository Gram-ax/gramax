import { cn } from "@core-ui/utils/cn";
import type { ComponentProps, CSSProperties } from "react";
import { ResponsiveContainer } from "recharts";
import { type ChartConfig, ChartContext } from "./ChartContext";

const containerClassName = cn(
	"flex justify-center text-xs",
	"[&_.recharts-cartesian-axis-tick_text]:fill-muted",
	"[&_.recharts-cartesian-grid_line]:stroke-secondary-border [&_.recharts-cartesian-grid_line]:[stroke-opacity:0.5]",
	"[&_.recharts-curve.recharts-tooltip-cursor]:stroke-secondary-border",
	"[&_.recharts-dot[stroke='#fff']]:stroke-transparent",
	"[&_.recharts-layer]:outline-none [&_.recharts-surface]:outline-none",
);

const colorVariables = (config: ChartConfig) =>
	Object.fromEntries(Object.entries(config).map(([key, { color }]) => [`--color-${key}`, color])) as CSSProperties;

interface ChartContainerProps extends ComponentProps<"div"> {
	config: ChartConfig;
	children: ComponentProps<typeof ResponsiveContainer>["children"];
}

/** Sizes a recharts chart to itself, gives it the kit's look and exposes each config key's color as `--color-<key>`. */
export const ChartContainer = ({ config, className, style, children, ...props }: ChartContainerProps) => (
	<ChartContext.Provider value={config}>
		<div className={cn(containerClassName, className)} style={{ ...colorVariables(config), ...style }} {...props}>
			<ResponsiveContainer>{children}</ResponsiveContainer>
		</div>
	</ChartContext.Provider>
);
