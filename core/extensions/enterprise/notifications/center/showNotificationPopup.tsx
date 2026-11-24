import { isActionRequired } from "@ext/enterprise/notifications/center/notificationCenterLogic";
import { headingOf, metaOf } from "@ext/enterprise/notifications/center/notificationTexts";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import { customToast, Toast } from "@ui-kit/Toast";
import type { MouseEvent } from "react";

export const POPUP_DURATION = 10_000;

export const showNotificationPopup = (item: NotificationItem, onOpen: (item: NotificationItem) => void) => {
	customToast(
		({ id, toast }) => {
			const onClick = (event: MouseEvent) => {
				if ((event.target as HTMLElement).closest("button")) return;
				toast.dismiss(id);
				onOpen(item);
			};
			return (
				<div className="cursor-pointer" data-testid="notification-popup" onClick={onClick}>
					<Toast
						closeAction
						description={metaOf(item)}
						focus="medium"
						onClose={() => toast.dismiss(id)}
						size="lg"
						status="default"
						title={<span className="font-semibold">{headingOf(item)}</span>}
					/>
				</div>
			);
		},
		{
			id: `notification-${item.id}`,
			duration: isActionRequired(item) ? Number.POSITIVE_INFINITY : POPUP_DURATION,
			position: "bottom-right",
		},
	);
};
