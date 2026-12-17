import { hasFilters } from "@ext/enterprise/notifications/center/logic/notificationCenterLogic";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import {
	PanelEmptyState,
	PanelEmptyStateDescription,
	PanelEmptyStateIcon,
	PanelEmptyStateTitle,
	PanelLoader,
} from "@ui-kit/FloatingPanel";
import { useShallow } from "zustand/react/shallow";

const NotificationsEmpty = ({ searching = false }: { searching?: boolean }) => {
	const { status, filtered, resetFilters, retryHistory, tab, setTab } = useNotificationCenterStore(
		useShallow((s) => ({
			status: s.status,
			filtered: hasFilters(s.filters),
			resetFilters: s.resetFilters,
			retryHistory: s.retryHistory,
			tab: s.tab,
			setTab: s.setTab,
		})),
	);

	if (status === "error")
		return (
			<PanelEmptyState className="pb-0">
				<PanelEmptyStateIcon icon="circle-alert" />
				<PanelEmptyStateTitle>{t("notifications.center.error")}</PanelEmptyStateTitle>
				<Button className="mt-3" onClick={() => void retryHistory()} size="sm" variant="outline">
					{t("settings-empty.retry")}
				</Button>
			</PanelEmptyState>
		);
	if (status === "loading") return <PanelLoader size="md">{t("notifications.center.loading")}</PanelLoader>;
	if (searching)
		return (
			<PanelEmptyState className="pb-0">
				<PanelEmptyStateIcon icon="search" />
				<PanelEmptyStateTitle>{t("notifications.center.filtered-title")}</PanelEmptyStateTitle>
			</PanelEmptyState>
		);
	if (filtered)
		return (
			<PanelEmptyState className="pb-0">
				<PanelEmptyStateIcon icon="filter" />
				<PanelEmptyStateTitle>{t("notifications.center.filtered-title")}</PanelEmptyStateTitle>
				<PanelEmptyStateDescription className="max-w-64 whitespace-pre-line">
					{t("notifications.center.filtered")}
				</PanelEmptyStateDescription>
				<Button className="mt-3" onClick={resetFilters} size="sm" variant="outline">
					{t("notifications.center.reset-filters")}
				</Button>
			</PanelEmptyState>
		);
	if (tab === "all")
		return (
			<PanelEmptyState className="pb-0">
				<PanelEmptyStateIcon icon="bell" />
				<PanelEmptyStateTitle>{t("notifications.center.empty")}</PanelEmptyStateTitle>
			</PanelEmptyState>
		);
	return (
		<PanelEmptyState className="pb-0">
			<PanelEmptyStateIcon icon="check-check" />
			<PanelEmptyStateTitle>{t("notifications.center.all-read-title")}</PanelEmptyStateTitle>
			<PanelEmptyStateDescription>{t("notifications.center.all-read")}</PanelEmptyStateDescription>
			<Button className="mt-3" onClick={() => setTab("all")} size="sm" variant="outline">
				{t("notifications.center.show-all")}
			</Button>
		</PanelEmptyState>
	);
};

export default NotificationsEmpty;
