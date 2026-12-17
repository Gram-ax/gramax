import MetricsDateFilter from "@ext/enterprise/components/admin/settings/metrics/components/filters/MetricsDateFilter";
import t from "@ext/localization/locale/translate";
import dayjs from "dayjs";
import type { DashboardPeriod } from "./useDashboardScope";

const DAY_FORMAT = "YYYY-MM-DD";

interface DashboardPeriodFilterProps {
	period: DashboardPeriod | null;
	firstAnswerAt: Date | null;
	disabled: boolean;
	onChange: (period: DashboardPeriod | null) => void;
}

export const DashboardPeriodFilter = ({ period, firstAnswerAt, disabled, onChange }: DashboardPeriodFilterProps) => {
	const allTimeLabel = t("enterprise.admin.quiz.dashboard.period.all-time");
	const dateRange = period ?? {
		startDate: dayjs(firstAnswerAt ?? undefined).format(DAY_FORMAT),
		endDate: dayjs().add(1, "day").format(DAY_FORMAT),
	};

	return (
		<MetricsDateFilter
			allTime={{ label: allTimeLabel, isActive: period === null, onSelect: () => onChange(null) }}
			dateRange={dateRange}
			disabled={disabled}
			interval={period?.interval ?? "custom"}
			label={period ? undefined : allTimeLabel}
			onChange={async (interval, startDate, endDate) => onChange({ interval, startDate, endDate })}
		/>
	);
};
