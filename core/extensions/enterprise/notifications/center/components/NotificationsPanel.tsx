import NotificationsFilter from "@ext/enterprise/notifications/center/components/Filters/NotificationsFilter";
import NotificationsEmpty from "@ext/enterprise/notifications/center/components/NotificationsEmpty";
import NotificationsList from "@ext/enterprise/notifications/center/components/NotificationsList";
import NotificationsReadAll from "@ext/enterprise/notifications/center/components/NotificationsReadAll";
import NotificationsView from "@ext/enterprise/notifications/center/components/NotificationsView";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/NotificationCenterStore";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import t from "@ext/localization/locale/translate";
import { Popover, PopoverAnchor, PopoverContent } from "@ui-kit/Popover";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { useRef } from "react";
import { useShallow } from "zustand/react/shallow";

const NotificationsPanel = ({ onOpen }: { onOpen: (item: NotificationItem) => void }) => {
	const { anchor, closePanel, hasItems } = useNotificationCenterStore(
		useShallow((s) => ({ anchor: s.panelAnchor, closePanel: s.closePanel, hasItems: s.items.length > 0 })),
	);
	const anchorRef = useRef(anchor);
	anchorRef.current = anchor;

	return (
		<ComponentVariantProvider variant="glass">
			<Popover onOpenChange={(open) => !open && closePanel()} open={anchor !== null}>
				<PopoverAnchor virtualRef={anchorRef} />
				<PopoverContent
					align="end"
					className="flex h-[min(560px,var(--radix-popover-content-available-height))] w-[400px] max-w-[calc(100vw-32px)] flex-col overflow-hidden p-0"
					data-testid="notifications-panel"
					// The avatar menu closes as the panel opens and gives the focus back to the avatar.
					onFocusOutside={(event) => event.preventDefault()}
					onOpenAutoFocus={(event) => event.preventDefault()}
				>
					<div className="flex items-center justify-between gap-4 p-2 pl-4">
						<TextOverflowTooltip className="min-w-0 flex-1 text-base font-semibold">
							{t("notifications.title")}
						</TextOverflowTooltip>
						<div className="flex shrink-0 items-center">
							<NotificationsReadAll />
							<NotificationsView />
							<NotificationsFilter />
						</div>
					</div>
					{hasItems ? <NotificationsList onOpen={onOpen} /> : <NotificationsEmpty />}
				</PopoverContent>
			</Popover>
		</ComponentVariantProvider>
	);
};

export default NotificationsPanel;
