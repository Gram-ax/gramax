import { useCallback } from "react";
import type { DashboardScope } from "../useDashboardScope";

export const useChartPeriod = ({ toggleDays }: DashboardScope, days: string[]) =>
	useCallback(
		(fromIndex: number, toIndex: number) => {
			const first = days[fromIndex];
			const last = days[toIndex];
			if (first && last) toggleDays(first, last);
		},
		[days, toggleDays],
	);
