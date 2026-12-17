import MetricsDateFilter from "@ext/enterprise/components/admin/settings/metrics/components/filters/MetricsDateFilter";
import type { FeedbackKind, ReportFilters, ReportOptionsList } from "../reportTypes";
import { ReportFilterDropdown } from "./ReportFilterDropdown";
import { ReportSearchInput } from "./ReportSearchInput";

interface ReportHeaderFiltersProps {
	kind: FeedbackKind;
	searchPlaceholder: string;
	lists: ReportOptionsList[];
	filters: ReportFilters;
	onChange: (update: Partial<ReportFilters>) => void;
}

export const ReportHeaderFilters = ({
	kind,
	searchPlaceholder,
	lists,
	filters,
	onChange,
}: ReportHeaderFiltersProps) => (
	<div className="flex justify-between gap-2">
		<ReportSearchInput onSearch={(search) => onChange({ search })} placeholder={searchPlaceholder} />
		<ReportFilterDropdown filters={filters} kind={kind} lists={lists} onChange={onChange} />
		<MetricsDateFilter
			dateRange={{ startDate: filters.startDate, endDate: filters.endDate }}
			disabled={false}
			interval={filters.interval}
			onChange={async (interval, startDate, endDate) => onChange({ interval, startDate, endDate })}
		/>
	</div>
);
