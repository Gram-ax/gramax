import NotificationCard from "@ext/enterprise/notifications/center/components/NotificationCard";
import NotificationStacks, {
	type RenderCard,
} from "@ext/enterprise/notifications/center/components/NotificationStacks";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/NotificationCenterStore";
import { useNotificationsViewStore } from "@ext/enterprise/notifications/center/NotificationsViewStore";
import { groupByPeriod, isActionRequired } from "@ext/enterprise/notifications/center/notificationCenterLogic";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import t from "@ext/localization/locale/translate";
import { PanelList } from "@ui-kit/FloatingPanel";
import { LoadMoreTrigger } from "@ui-kit/LoadMoreTrigger";
import { useShallow } from "zustand/react/shallow";

const SECTION_TITLE = "px-3 pt-3 pb-1 text-xs font-medium uppercase text-muted";

const NotificationsList = ({ onOpen }: { onOpen: (item: NotificationItem) => void }) => {
	const { items, hasMore, loadMore } = useNotificationCenterStore(
		useShallow((s) => ({ items: s.items, hasMore: !!s.nextCursor, loadMore: s.loadMore })),
	);
	const grouping = useNotificationsViewStore((s) => s.grouping);
	const pending = items.filter(isActionRequired);
	const rest = items.filter((item) => !isActionRequired(item));

	const card: RenderCard = (item, { onExpand, title } = {}) => (
		<NotificationCard item={item} key={item.id} onExpand={onExpand} onOpen={onOpen} title={title} />
	);

	return (
		<PanelList className="mt-0 px-1 pb-1">
			{pending.length > 0 && (
				<section data-testid="notifications-action-required">
					<div className={SECTION_TITLE}>
						{t("notifications.center.action-required")} · {pending.length}
					</div>
					{pending.map((item) => card(item))}
				</section>
			)}
			{groupByPeriod(rest, new Date()).map(({ period, items }) => (
				<section key={period}>
					<div className={SECTION_TITLE}>{t(`notifications.center.periods.${period}`)}</div>
					{grouping === "none" ? (
						items.map((item) => card(item))
					) : (
						<NotificationStacks by={grouping} card={card} items={items} key={grouping} />
					)}
				</section>
			))}
			<LoadMoreTrigger
				hasMore={hasMore}
				loadingText={t("notifications.center.loading")}
				onLoad={() => void loadMore()}
			/>
		</PanelList>
	);
};

export default NotificationsList;
