import CatalogAndActorFilters from "@ext/enterprise/notifications/center/components/Filters/CatalogAndActorFilters";
import PeriodFilter from "@ext/enterprise/notifications/center/components/Filters/PeriodFilter";
import UnreadOrAllTabs from "@ext/enterprise/notifications/center/components/Filters/UnreadOrAllTabs";
import { hasFilters } from "@ext/enterprise/notifications/center/logic/notificationCenterLogic";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import t from "@ext/localization/locale/translate";
import { ReviewMenu, ReviewMenuSection } from "@ext/review/components/Menu/ReviewMenu";
import { Button } from "@ui-kit/Button";
import { useShallow } from "zustand/react/shallow";

const NotificationsFilter = () => {
	const { changed, resetFilters } = useNotificationCenterStore(
		useShallow((s) => ({ changed: s.tab !== "all" || hasFilters(s.filters), resetFilters: s.resetFilters })),
	);

	return (
		<ReviewMenu
			align="end"
			className="max-h-[var(--radix-popover-content-available-height)] w-80 overflow-y-auto"
			hasIndicator={changed}
			headerAction={
				<Button
					className="h-auto p-1 text-xs font-normal text-muted"
					onClick={resetFilters}
					size="xs"
					variant="text"
				>
					{t("notifications.center.reset")}
				</Button>
			}
			icon="filter"
			indicatorClassName="bg-status-error"
			title={t("notifications.center.filters")}
		>
			<UnreadOrAllTabs />
			<ReviewMenuSection title={t("notifications.center.period")}>
				<PeriodFilter />
			</ReviewMenuSection>
			<CatalogAndActorFilters />
		</ReviewMenu>
	);
};

export default NotificationsFilter;
