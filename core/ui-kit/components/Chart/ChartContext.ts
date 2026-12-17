import type { ReactNode } from "react";
import { createContext, useContext } from "react";

export type ChartConfig = Record<
	string,
	{
		label: ReactNode;
		color: string;
		formatValue?: (value: number) => string;
	}
>;

export const ChartContext = createContext<ChartConfig | null>(null);

export const useChart = () => {
	const config = useContext(ChartContext);
	if (!config) throw new Error("useChart must be used within a <ChartContainer />");
	return config;
};
