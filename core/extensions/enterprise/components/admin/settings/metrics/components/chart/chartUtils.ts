import DateUtils from "@core-ui/utils/dateUtils";
import dayjs from "dayjs";

export type AxisLabelFormat = "daily" | "weekly" | "monthly";

const axisDateOptions: Record<AxisLabelFormat, Intl.DateTimeFormatOptions> = {
	daily: { day: "2-digit", month: "2-digit" },
	weekly: { day: "2-digit", month: "short" },
	monthly: { month: "short", year: "numeric" },
};

export const formatDateForAxis = (date: string, format: AxisLabelFormat): string => {
	return DateUtils.formatDate(dayjs(date).toDate(), axisDateOptions[format]);
};

export const aggregateByPeriod = <T extends { date: string }>(
	dataSet: T[],
	periodUnit: "week" | "month",
	aggregateFn: (existing: T, point: T) => void,
): T[] => {
	const periodMap = new Map<string, T>();

	for (const point of dataSet) {
		const periodKey = dayjs(point.date).startOf(periodUnit).format("YYYY-MM-DD");
		const existing = periodMap.get(periodKey);

		if (existing) {
			aggregateFn(existing, point);
		} else {
			periodMap.set(periodKey, { ...point });
		}
	}

	return Array.from(periodMap.values()).sort((a, b) => a.date.localeCompare(b.date));
};
