import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import t from "@ext/localization/locale/translate";
import { DropdownMenuItem } from "@ui-kit/Dropdown";
import { useState } from "react";

const NotificationStatusAction = ({ item }: { item: NotificationItem }) => {
	const setRead = useNotificationCenterStore((s) => s.setRead);
	const [busy, setBusy] = useState(false);
	const label = item.unread ? "notifications.center.mark-read" : "notifications.center.mark-unread";

	const onSelect = () => {
		setBusy(true);
		void setRead([item.id], item.unread).finally(() => setBusy(false));
	};
	return (
		<DropdownMenuItem disabled={busy} onSelect={onSelect}>
			{t(label)}
		</DropdownMenuItem>
	);
};

export default NotificationStatusAction;
