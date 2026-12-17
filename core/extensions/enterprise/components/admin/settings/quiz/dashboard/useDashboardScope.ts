import type { MetricsInterval } from "@ext/enterprise/components/admin/settings/metrics/utils";
import dayjs from "dayjs";
import { useCallback, useMemo, useState } from "react";
import type { AnswersRange } from "./useFormAnswers";

const DAY_FORMAT = "YYYY-MM-DD";

export type DashboardPeriod = { interval: MetricsInterval; startDate: string; endDate: string };

export const useDashboardScope = (initialVersion: string | null) => {
	const [period, setPeriod] = useState<DashboardPeriod | null>(null);
	const [version, setVersion] = useState<string | null>(initialVersion);

	const range = useMemo<AnswersRange>(
		() =>
			period
				? {
						from: dayjs(period.startDate).toDate(),
						to: dayjs(period.endDate).subtract(1, "day").toDate(),
					}
				: {},
		[period],
	);

	const toggleDays = useCallback((startDate: string, lastDay: string) => {
		const endDate = dayjs(lastDay).add(1, "day").format(DAY_FORMAT);
		setPeriod((prev) =>
			prev?.startDate === startDate && prev.endDate === endDate
				? null
				: { interval: "custom", startDate, endDate },
		);
	}, []);

	return { period, setPeriod, toggleDays, version, setVersion, range };
};

export type DashboardScope = ReturnType<typeof useDashboardScope>;
