import { useDebounceValue } from "@core-ui/hooks/useDebounceValue";
import { ProviderPanelSearch } from "@ext/articleProvider/components/ProviderPanel/ProviderPanelSearch";
import NotificationsFilter from "@ext/enterprise/notifications/center/components/Filters/NotificationsFilter";
import NotificationsEmpty from "@ext/enterprise/notifications/center/components/NotificationsEmpty";
import NotificationsList from "@ext/enterprise/notifications/center/components/NotificationsList";
import NotificationsReadAll from "@ext/enterprise/notifications/center/components/NotificationsReadAll";
import NotificationsView from "@ext/enterprise/notifications/center/components/NotificationsView";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { PanelHeaderButton } from "@ui-kit/FloatingPanel";
import { Loader } from "@ui-kit/Loader";
import { Popover, PopoverAnchor, PopoverContent } from "@ui-kit/Popover";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";

const NotificationsPanel = ({
	onOpen,
	onCompose: _onCompose,
	onSettings,
}: {
	onOpen: (item: NotificationItem) => void;
	onCompose?: () => void;
	onSettings?: () => void;
}) => {
	const { anchor, closePanel } = useNotificationCenterStore(
		useShallow((s) => ({
			anchor: s.panelAnchor,
			closePanel: s.closePanel,
		})),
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
							{/* Temporarily hidden: "Create notification" ("+") entry point
							{_onCompose && (
								<PanelHeaderButton
									icon="plus"
									label={t("notifications.broadcast.title")}
									onClick={_onCompose}
									size="sm"
								/>
							)}
							*/}
							<NotificationsReadAll />
							<NotificationsView />
							<NotificationsFilter />
							{onSettings && (
								<PanelHeaderButton
									icon="settings"
									label={t("notifications.settings")}
									onClick={onSettings}
									size="sm"
								/>
							)}
						</div>
					</div>
					<NotificationSearchResults onOpen={onOpen} />
				</PopoverContent>
			</Popover>
		</ComponentVariantProvider>
	);
};

const NotificationSearchResults = ({ onOpen }: { onOpen: (item: NotificationItem) => void }) => {
	const [input, setInput] = useState("");
	const { value: query } = useDebounceValue(input.trim().toLowerCase(), 300);
	const hasItems = useNotificationCenterStore((s) => s.items.length > 0);
	const loading = useNotificationCenterStore((s) => s.status === "loading");
	const error = useNotificationCenterStore((s) => s.status === "error");
	const hasMore = useNotificationCenterStore((s) => s.nextCursor !== null);
	const retryHistory = useNotificationCenterStore((s) => s.retryHistory);

	return (
		<>
			<div className="shrink-0 px-3 pb-1.5">
				<ProviderPanelSearch
					ariaLabel={t("notifications.center.search-label")}
					onQueryChange={setInput}
					placeholder={t("notifications.center.search-placeholder")}
					query={input}
				/>
			</div>
			{hasItems && loading && (
				<div className="flex shrink-0 items-center gap-2 px-4 py-1 text-xs text-muted" role="status">
					<Loader size="sm" />
					{t("notifications.center.loading")}
				</div>
			)}
			{hasItems && error && (
				<div className="flex shrink-0 items-center justify-between gap-2 px-4 py-2">
					<span className="text-sm text-muted" role="alert">
						{t(hasMore ? "notifications.center.older-error" : "notifications.center.error")}
					</span>
					<Button onClick={() => void retryHistory()} size="sm" variant="outline">
						{t("settings-empty.retry")}
					</Button>
				</div>
			)}
			{hasItems ? (
				<NotificationsList key={query} onOpen={onOpen} query={query} />
			) : (
				<NotificationsEmpty searching={!!query} />
			)}
		</>
	);
};

export default NotificationsPanel;
