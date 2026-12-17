import { useMemo } from "react";
import { formatShortDay } from "../format";

export type ChartSeries = { key: string; name: string; color: string; values: number[] };

export const TIMELINE_HEIGHT = 300;

export function useTimelinePlot(days: string[], series: ChartSeries[], stacked: boolean) {
	const { fields, rows } = useMemo(() => {
		const fields = series.map((item, index) => ({
			name: `value${index}`,
			title: item.name,
			format: "integer",
			color: item.color,
		}));
		if (!fields.length) fields.push({ name: "value0", title: "", format: "integer", color: "#00000000" });
		const rows = days.map((key, day) => ({
			key,
			...Object.fromEntries(fields.map((field, index) => [field.name, series[index]?.values[day] ?? 0])),
		}));
		return { fields, rows };
	}, [days, series]);
	return {
		fields,
		rows,
		height: TIMELINE_HEIGHT,
		formatLabel: formatShortDay,
		type: stacked ? ("bar" as const) : ("area" as const),
	};
}
