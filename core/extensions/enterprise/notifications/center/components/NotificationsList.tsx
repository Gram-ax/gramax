import { NotificationListRow } from "@ext/enterprise/notifications/center/components/NotificationListRow";
import NotificationsEmpty from "@ext/enterprise/notifications/center/components/NotificationsEmpty";
import { useNotificationsList } from "@ext/enterprise/notifications/center/hooks/useNotificationsList";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import t from "@ext/localization/locale/translate";
import { LoadMoreTrigger } from "@ui-kit/LoadMoreTrigger";
import { ScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";

const NotificationsList = ({ onOpen, query = "" }: { query?: string; onOpen: (item: NotificationItem) => void }) => {
	const { scrollRef, virtualizer, rows, setActiveKey, toggle, hasMore, loading, loadMore, searchEmpty } =
		useNotificationsList(query);
	if (searchEmpty) return <NotificationsEmpty searching />;

	return (
		<ScrollShadowContainer
			className="mt-0 flex min-h-0 flex-1 flex-col overflow-x-hidden px-1 pb-1"
			data-testid="notifications-list"
			ref={scrollRef}
		>
			<div className="relative w-full shrink-0" style={{ height: virtualizer.getTotalSize() }}>
				{virtualizer.getVirtualItems().map((virtualRow) => {
					const row = rows[virtualRow.index];
					return (
						<div
							className="absolute left-0 top-0 w-full"
							data-index={virtualRow.index}
							key={virtualRow.key}
							onFocusCapture={() => setActiveKey(row.key)}
							onPointerDownCapture={() => setActiveKey(row.key)}
							ref={virtualizer.measureElement}
							style={{ transform: `translateY(${virtualRow.start}px)` }}
						>
							<NotificationListRow onOpen={onOpen} onToggle={toggle} row={row} />
						</div>
					);
				})}
			</div>
			<LoadMoreTrigger
				hasMore={hasMore}
				isLoading={loading}
				loadingText={t("notifications.center.loading")}
				onLoad={() => void loadMore()}
			/>
		</ScrollShadowContainer>
	);
};

export default NotificationsList;
