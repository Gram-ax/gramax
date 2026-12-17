import t from "@ext/localization/locale/translate";
import { ReviewListItem } from "@ext/review/components/ListItems/ReviewListItem";
import type { GroupedItem, ScopedItemList } from "@ext/review/logic/hooks/useScopedItems";
import { useScrollToItem } from "@ext/review/logic/hooks/useScrollToItem";
import { useReviewNotificationsStore } from "@ext/review/logic/store/ReviewNotificationsStore";
import type { ReviewListItem as ReviewListItemModel } from "@ext/review/models/ReviewList";
import { useVirtualizer } from "@tanstack/react-virtual";
import { PanelLoader } from "@ui-kit/FloatingPanel";
import { ListGroupHeader } from "@ui-kit/ListGroupHeader";
import { ScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";
import { forwardRef, type HTMLAttributes, useCallback, useMemo, useRef, useState } from "react";

type VirtualRow =
	| { type: "group-header"; label: string; items: ReviewListItemModel[]; unreadCount: number; groupKey: string }
	| { type: "item"; item: ReviewListItemModel };

interface ReviewItemProps extends Omit<HTMLAttributes<HTMLDivElement>, "onClick"> {
	index: number;
	item: ReviewListItemModel;
	onClick: (item: ReviewListItemModel) => void;
}

const getItemId = (item: ReviewListItemModel) => `${item.pathname}-${item.id}`;

const Item = forwardRef<HTMLDivElement, ReviewItemProps>(({ index, item, onClick, ...props }, ref) => {
	const isRead = useReviewNotificationsStore(
		(state) => !!state.notifications.find((n) => n.id === item?.id)?.viewedAt,
	);

	return (
		<div data-index={index} ref={ref} {...props}>
			<ReviewListItem {...item} isRead={isRead} onClick={() => onClick(item)} />
		</div>
	);
});

const buildFlatRows = (
	data: ScopedItemList,
	notifications: { id: string; viewedAt?: string }[],
	collapsedGroups: Set<string>,
): VirtualRow[] => {
	if (!data.isGrouped) {
		return (data.items as ReviewListItemModel[]).map((item) => ({ type: "item", item }));
	}

	const rows: VirtualRow[] = [];
	for (const [label, groupItems] of data.items as GroupedItem) {
		const groupKey = `${label}-${groupItems?.[0]?.pathname ?? groupItems.length}`;
		const unreadCount = groupItems.filter((item) => !notifications.find((n) => n.id === item.id)?.viewedAt).length;

		rows.push({ type: "group-header", label, items: groupItems, unreadCount, groupKey });
		if (!collapsedGroups.has(groupKey)) {
			for (const item of groupItems) {
				rows.push({ type: "item", item });
			}
		}
	}
	return rows;
};

export const ReviewItemsList = ({ data, isLoading }: { data: ScopedItemList; isLoading: boolean }) => {
	const onItemClick = useScrollToItem();
	const readItem = useReviewNotificationsStore((state) => state.readItem);
	const notifications = useReviewNotificationsStore((state) => state.notifications);
	const scrollRef = useRef<HTMLDivElement>(null);
	const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());

	const onClickHandler = useCallback(
		(item: ReviewListItemModel) => {
			onItemClick(item);
			readItem(item.id);
		},
		[onItemClick, readItem],
	);

	const toggleGroup = useCallback((groupKey: string) => {
		setCollapsedGroups((prev) => {
			const next = new Set(prev);
			if (next.has(groupKey)) next.delete(groupKey);
			else next.add(groupKey);
			return next;
		});
	}, []);

	const flatRows = useMemo(
		() => buildFlatRows(data, notifications, collapsedGroups),
		[data, notifications, collapsedGroups],
	);

	const virtualizer = useVirtualizer({
		count: flatRows.length,
		getScrollElement: () => scrollRef.current,
		estimateSize: () => 64,
		overscan: 5,
		getItemKey: (index) => {
			const row = flatRows[index];
			return row.type === "group-header" ? `header-${row.groupKey}` : `item-${getItemId(row.item)}`;
		},
	});

	if (isLoading) return <PanelLoader size="md">{t("loading")}</PanelLoader>;

	const virtualItems = virtualizer.getVirtualItems();

	return (
		<ScrollShadowContainer className="min-h-0 flex-1 overflow-x-hidden px-2 pb-2" ref={scrollRef}>
			<div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
				{virtualItems.map((virtualItem) => {
					const row = flatRows[virtualItem.index];
					if (!row) return null;
					if (row.type === "group-header") {
						return (
							<ListGroupHeader
								count={row.items.length}
								data-index={virtualItem.index}
								key={virtualItem.key}
								label={row.label}
								onToggle={() => toggleGroup(row.groupKey)}
								open={!collapsedGroups.has(row.groupKey)}
								ref={virtualizer.measureElement}
								style={{
									position: "absolute",
									top: 0,
									left: 0,
									width: "100%",
									transform: `translateY(${virtualItem.start}px)`,
								}}
								unreadCount={row.unreadCount}
							/>
						);
					}
					if (!row.item) return null;
					return (
						<Item
							index={virtualItem.index}
							item={row.item}
							key={virtualItem.key}
							onClick={onClickHandler}
							ref={virtualizer.measureElement}
							style={{
								position: "absolute",
								top: 0,
								left: 0,
								width: "100%",
								transform: `translateY(${virtualItem.start}px)`,
							}}
						/>
					);
				})}
			</div>
		</ScrollShadowContainer>
	);
};
