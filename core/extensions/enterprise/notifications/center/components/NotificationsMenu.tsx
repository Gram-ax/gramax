import {
	badgeCount,
	formatNotificationsCount,
} from "@ext/enterprise/notifications/center/logic/notificationCenterLogic";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import t from "@ext/localization/locale/translate";
import { Counter } from "@ui-kit/Counter";
import { DropdownMenuItem } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { forwardRef, type ReactNode, type RefObject } from "react";

const useCenterRunning = () => useNotificationCenterStore((s) => s.client !== null);

const useBadge = () => formatNotificationsCount(useNotificationCenterStore((s) => badgeCount(s.summary)));

/** Wraps the avatar menu trigger: the counter sits on its corner outside the button, whose content box clips. */
export const NotificationsAvatarBadge = forwardRef<HTMLSpanElement, { children: ReactNode }>(({ children }, ref) => {
	const running = useCenterRunning();
	const badge = useBadge();
	return (
		<span className="relative inline-flex" ref={ref}>
			{children}
			{running && badge && (
				<Counter
					className="pointer-events-none absolute -top-0.5 -right-0.5 rounded-full"
					data-testid="notifications-avatar-counter"
					size="xs"
					status="error"
				>
					{badge}
				</Counter>
			)}
		</span>
	);
});

export const NotificationsMenuItem = ({ anchor }: { anchor: RefObject<HTMLElement> }) => {
	const running = useCenterRunning();
	const badge = useBadge();
	const openPanel = useNotificationCenterStore((s) => s.openPanel);
	if (!running) return null;
	return (
		<DropdownMenuItem
			className="rounded-lg"
			data-testid="notifications-menu-item"
			onSelect={() => anchor.current && openPanel(anchor.current)}
		>
			<Icon aria-hidden icon="bell-dot" />
			<span className="flex-1">{t("notifications.title")}</span>
			{badge && (
				<Counter className="rounded-full" size="sm" status="error">
					{badge}
				</Counter>
			)}
		</DropdownMenuItem>
	);
};
