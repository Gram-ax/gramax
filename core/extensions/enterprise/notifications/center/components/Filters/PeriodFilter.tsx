import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import { ReviewDateFilter } from "@ext/review/components/Filters/ReviewDateFilter";
import { useShallow } from "zustand/react/shallow";

const PeriodFilter = () => {
	const { filters, setFilters } = useNotificationCenterStore(
		useShallow((s) => ({ filters: s.filters, setFilters: s.setFilters })),
	);

	return (
		<ReviewDateFilter
			onChange={(range) =>
				setFilters({ ...filters, from: range.from?.toISOString(), to: range.to?.toISOString() })
			}
			value={{
				from: filters.from ? new Date(filters.from) : null,
				to: filters.to ? new Date(filters.to) : null,
			}}
		/>
	);
};

export default PeriodFilter;
