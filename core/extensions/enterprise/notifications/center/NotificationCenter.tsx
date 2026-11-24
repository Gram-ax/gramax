import { useRouter } from "@core/Api/useRouter";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import useDesktopEnterpriseSession from "@ext/enterprise/components/SingInOut/hooks/useDesktopEnterpriseSession";
import CatalogNotLoadedDialog from "@ext/enterprise/notifications/center/components/CatalogNotLoadedDialog";
import NotificationsPanel from "@ext/enterprise/notifications/center/components/NotificationsPanel";
import NotificationCenterClient from "@ext/enterprise/notifications/center/NotificationCenterClient";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/NotificationCenterStore";
import {
	freshItems,
	mayHaveUnread,
	repositoryPath,
} from "@ext/enterprise/notifications/center/notificationCenterLogic";
import { takePendingOpen } from "@ext/enterprise/notifications/center/pendingOpen";
import { showNotificationPopup } from "@ext/enterprise/notifications/center/showNotificationPopup";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import { getNotificationArticlePathname } from "@ext/enterprise/notifications/getNotificationArticlePathname";
import { useNotificationWebSocketStore } from "@ext/enterprise/notifications/NotificationWebSocketStore";
import {
	NOTIFICATION_ITEM_EVENT,
	notificationWebSocketService,
} from "@ext/enterprise/notifications/WebSocketService/NotificationWebSocketService";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { useShallow } from "zustand/react/shallow";

/** WebSocket only speeds the editor up; the counter and the reader's popups come from this poll. */
export const POLL_INTERVAL = 60_000;

const MAX_POPUPS = 3;

type OpenRef = RefObject<(item: NotificationItem) => Promise<void>>;

const center = () => useNotificationCenterStore.getState();

export const NotificationCenter = () => {
	const getApiUrlCreator = useGetApiUrlCreator();
	const { isCurrentEnterpriseSession: isLogged } = useDesktopEnterpriseSession();
	const { catalogNotLoaded, setCatalogNotLoaded, summaryLoaded } = useNotificationCenterStore(
		useShallow((s) => ({
			catalogNotLoaded: s.catalogNotLoaded,
			setCatalogNotLoaded: s.setCatalogNotLoaded,
			summaryLoaded: s.summary !== null,
		})),
	);

	useEffect(() => {
		const apiUrlCreator = getApiUrlCreator();
		center().setClient(isLogged ? new NotificationCenterClient(apiUrlCreator) : null);
	}, [isLogged, getApiUrlCreator]);

	useEffect(() => {
		if (!isLogged) center().reset();
	}, [isLogged]);

	const open = useOpenNotification();
	useSummaryPolling(isLogged, open);
	useNotificationSocket(isLogged, open);
	useReadOnOpen(isLogged && summaryLoaded);
	usePendingOpen(isLogged, open);

	if (!isLogged) return null;
	return (
		<>
			<NotificationsPanel onOpen={(item) => void open.current(item)} />
			{catalogNotLoaded && (
				<CatalogNotLoadedDialog
					key={catalogNotLoaded.item.id}
					onClose={() => setCatalogNotLoaded(null)}
					value={catalogNotLoaded}
				/>
			)}
		</>
	);
};

const popUp = (items: NotificationItem[], open: OpenRef) => {
	for (const item of items.slice(0, MAX_POPUPS)) {
		center().markShown(item.id);
		center().receive(item);
		showNotificationPopup(item, (clicked) => void open.current(clicked));
	}
};

// The router is new on every render: timers and the socket must not restart with it.
const useOpenNotification = (): OpenRef => {
	const router = useRouter();
	const open = async (item: NotificationItem) => {
		const store = center();
		if (item.deleted) return store.setUnreachable(item.id, "deleted");
		const markRead = () => item.unread && void store.setRead([item.id], true);

		if (!item.resourceId || !item.path) {
			if (!item.articleUrl) return markRead();
			store.closePanel();
			await router.pushPath(getNotificationArticlePathname(item.articleUrl));
			return markRead();
		}

		const target = await store.client?.resolve(item.resourceId, item.path);
		if (!target) return;
		if (target.kind === "catalogNotLoaded")
			return store.setCatalogNotLoaded({ item, catalogName: target.catalogName });
		if (target.kind !== "article") return store.setUnreachable(item.id, target.kind);

		store.closePanel();
		await router.pushPath(item.anchor ? `${target.pathname}#${item.anchor}` : target.pathname);
		markRead();
	};
	const ref = useRef(open);
	ref.current = open;
	return ref;
};

// Asked with the socket open too: an event handled by another GES replica reaches this page only this way.
const useSummaryPolling = (enabled: boolean, open: OpenRef) => {
	useEffect(() => {
		if (!enabled) return;
		const poll = async () => {
			const summary = await center().refreshSummary();
			if (!summary) return;
			const latest = summary.latestUnreadId ?? 0;
			const { lastShownId } = center();
			// What is unread when the page opens is not news.
			if (lastShownId === null) return center().markShown(latest);
			if (latest <= lastShownId) return;
			const page = await center().client?.history("unread");
			// The socket may have shown some while the history loaded.
			if (page) popUp(freshItems(page.items, center().lastShownId ?? lastShownId), open);
		};
		void poll();
		const timer = setInterval(() => void poll(), POLL_INTERVAL);
		return () => clearInterval(timer);
	}, [enabled, open]);
};

const useNotificationSocket = (enabled: boolean, open: OpenRef) => {
	const context = PageDataContextService.value;
	const sourceDatas = SourceDataService.value;
	const gesUrl = context?.conf?.enterprise?.gesUrl;
	const userEmail = context?.user?.info?.mail;
	// biome-ignore lint/correctness/useExhaustiveDependencies: sourceDatas is reactive service state, token must recompute with it
	const wsToken = useMemo(
		() => (gesUrl ? getEnterpriseSourceData(sourceDatas, gesUrl)?.token : undefined),
		[sourceDatas, gesUrl],
	);

	useEffect(() => {
		if (!enabled || !gesUrl || !userEmail || !wsToken) return;
		useNotificationWebSocketStore.getState().connect(userEmail, gesUrl, wsToken);
		const onItem = (data: unknown) => {
			popUp(freshItems([data as NotificationItem], center().lastShownId ?? 0), open);
			void center().refreshSummary();
		};
		notificationWebSocketService.on(NOTIFICATION_ITEM_EVENT, onItem);
		return () => notificationWebSocketService.off(NOTIFICATION_ITEM_EVENT, onItem);
	}, [enabled, gesUrl, userEmail, wsToken, open]);
};

const useCurrentCatalog = () =>
	useCatalogPropsStore(
		useShallow((s) => ({
			name: s.data?.name,
			basePath: s.data?.basePath ?? null,
			repositoryName: s.data?.repositoryName,
		})),
	);

// Articles are opened far more often than notifications come: asked only when the summary may list the article.
const useReadOnOpen = (enabled: boolean) => {
	const refPath = useArticlePropsStore((s) => s?.data?.ref?.path);
	const catalog = useCurrentCatalog();
	const checked = useRef<string | null>(null);

	useEffect(() => {
		if (!enabled || !refPath || !catalog.name) return;
		const key = `${catalog.name}:${refPath}`;
		if (checked.current === key) return;
		checked.current = key;

		const { summary, client, refreshSummary } = center();
		const repoPath = repositoryPath(refPath, catalog.basePath, catalog.name);
		if (!summary || !client || !mayHaveUnread(summary, catalog.repositoryName || catalog.name, repoPath)) return;
		void client.readArticle(catalog.name, refPath).then((ok) => ok && refreshSummary());
	}, [enabled, refPath, catalog.name, catalog.basePath, catalog.repositoryName]);
};

const usePendingOpen = (enabled: boolean, open: OpenRef) => {
	const { name } = useCurrentCatalog();
	useEffect(() => {
		if (!enabled || !name) return;
		const pending = takePendingOpen(name);
		if (pending) void open.current(pending.item);
	}, [enabled, name, open]);
};
