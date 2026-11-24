import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { isNotificationCenterOn } from "@ext/enterprise/notifications/center/isNotificationCenterOn";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/NotificationCenterStore";
import { badgeCount, formatNotificationsCount } from "@ext/enterprise/notifications/center/notificationCenterLogic";
import t from "@ext/localization/locale/translate";
import { Counter } from "@ui-kit/Counter";
import { DropdownMenuItem, DropdownMenuLabel } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { forwardRef, type ReactNode, type RefObject } from "react";

const useCenterRunning = () => useNotificationCenterStore((s) => s.client !== null);

const useBadge = () => formatNotificationsCount(useNotificationCenterStore((s) => badgeCount(s.summary)));

/** Wraps the avatar menu trigger: the counter sits on its corner outside the button, whose content box clips. */
export const NotificationsAvatarBadge = forwardRef<HTMLSpanElement, { children: ReactNode }>(({ children }, ref) => {
	const running = useCenterRunning();
	const badge = useBadge();
	if (!running) return <>{children}</>;
	return (
		<span className="relative inline-flex" ref={ref}>
			{children}
			{badge && (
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
			<Icon icon="bell" />
			<span className="flex-1">{t("notifications.title")}</span>
			{badge && (
				<Counter size="sm" status="error">
					{badge}
				</Counter>
			)}
		</DropdownMenuItem>
	);
};

export const NotificationsSignInHint = () => {
	if (!isNotificationCenterOn(PageDataContextService.value)) return null;
	return (
		<DropdownMenuLabel className="text-xs font-normal text-muted">
			{t("notifications.center.sign-in")}
		</DropdownMenuLabel>
	);
};
