import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import t from "@ext/localization/locale/translate";
import { PanelHeaderButton } from "@ui-kit/FloatingPanel";
import { useShallow } from "zustand/react/shallow";

const NotificationsReadAll = () => {
	const { unread, markAllRead } = useNotificationCenterStore(
		useShallow((s) => ({ unread: s.summary?.unread ?? 0, markAllRead: s.markAllRead })),
	);

	return (
		<PanelHeaderButton
			count={unread}
			icon="big-check2"
			label={t("notifications.center.read-all")}
			onClick={() => void markAllRead()}
			size="sm"
		/>
	);
};

export default NotificationsReadAll;
