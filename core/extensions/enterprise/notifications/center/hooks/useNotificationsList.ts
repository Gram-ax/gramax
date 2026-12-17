import { notificationListRows } from "@ext/enterprise/notifications/center/logic/notificationListRows";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import { useNotificationsViewStore } from "@ext/enterprise/notifications/center/stores/NotificationsViewStore";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";

export const useNotificationsList = (query: string) => {
	const { items, hasMore, loadMore, loading, failed, settled } = useNotificationCenterStore(
		useShallow((s) => ({
			items: s.items,
			hasMore: !!s.nextCursor,
			loadMore: s.loadMore,
			loading: s.status === "loading",
			failed: s.status === "error",
			settled: s.status === "idle",
		})),
	);
	const grouping = useNotificationsViewStore((s) => s.grouping);
	const scrollRef = useRef<HTMLDivElement>(null);
	const [expanded, setExpanded] = useState({ grouping, keys: new Set<string>() });
	const [activeKey, setActiveKey] = useState<string>();
	const rows = useMemo(
		() => notificationListRows(items, grouping, expanded.keys, new Date(), query),
		[items, grouping, expanded, query],
	);
	const hasHistory = items.length > 0;
	useEffect(
		() =>
			setExpanded((current) => {
				const reset = current.grouping !== grouping || (!hasHistory && current.keys.size > 0);
				return reset ? { grouping, keys: new Set() } : current;
			}),
		[grouping, hasHistory],
	);
	const activeIndex = useMemo(() => rows.findIndex((row) => row.key === activeKey), [rows, activeKey]);
	const getItemKey = useCallback((index: number) => rows[index].key, [rows]);
	const estimateSize = useCallback((index: number) => (rows[index].type === "heading" ? 32 : 112), [rows]);
	const rangeExtractor = useCallback<typeof defaultRangeExtractor>(
		(range) => {
			const visible = new Set(defaultRangeExtractor(range));
			if (activeIndex !== -1) visible.add(activeIndex);
			return [...visible].sort((a, b) => a - b);
		},
		[activeIndex],
	);
	const virtualizer = useVirtualizer({
		count: rows.length,
		getScrollElement: () => scrollRef.current,
		getItemKey,
		estimateSize,
		overscan: 5,
		rangeExtractor,
		useAnimationFrameWithResizeObserver: true,
	});
	const toggle = (key: string) =>
		setExpanded((current) => {
			const next = new Set(current.keys);
			if (!next.delete(key)) next.add(key);
			return { grouping, keys: next };
		});

	return {
		scrollRef,
		virtualizer,
		rows,
		setActiveKey,
		toggle,
		hasMore: hasMore && !failed,
		loading,
		loadMore,
		searchEmpty: !!query && !rows.length && !hasMore && settled,
	};
};
