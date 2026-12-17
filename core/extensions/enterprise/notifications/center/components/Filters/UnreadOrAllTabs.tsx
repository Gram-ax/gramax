import { formatNotificationsCount } from "@ext/enterprise/notifications/center/logic/notificationCenterLogic";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import type { NotificationsTab } from "@ext/enterprise/notifications/center/types";
import t from "@ext/localization/locale/translate";
import { Counter } from "@ui-kit/Counter";
import { Tabs, TabsList, TabsTrigger } from "@ui-kit/Tabs";
import { useShallow } from "zustand/react/shallow";

const UnreadOrAllTabs = () => {
	const { tab, setTab, unread } = useNotificationCenterStore(
		useShallow((s) => ({ tab: s.tab, setTab: s.setTab, unread: formatNotificationsCount(s.summary?.unread ?? 0) })),
	);

	return (
		<Tabs onValueChange={(value) => setTab(value as NotificationsTab)} value={tab}>
			<TabsList className="grid !h-auto w-full grid-cols-2 p-0.5">
				<TabsTrigger className="h-7 gap-1 px-2 py-1 text-sm" value="unread">
					{t("notifications.center.unread")}
					{unread && (
						<Counter className="rounded-full" size="xs" variant="secondary">
							{unread}
						</Counter>
					)}
				</TabsTrigger>
				<TabsTrigger className="h-7 gap-1 px-2 py-1 text-sm" value="all">
					{t("notifications.center.all")}
				</TabsTrigger>
			</TabsList>
		</Tabs>
	);
};

export default UnreadOrAllTabs;
