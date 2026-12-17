import { useRouter } from "@core/Api/useRouter";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { PlatformServiceNew } from "@core-ui/PlatformService";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import useDesktopEnterpriseSession from "@ext/enterprise/components/SingInOut/hooks/useDesktopEnterpriseSession";
import { gesEventsSocket, NOTIFICATION_ITEM_EVENT } from "@ext/enterprise/events/socket/GesEventsSocket";
import { useGesEventsSocketStore } from "@ext/enterprise/events/socket/gesEventsSocketStore";
import { useGesSocketCredentials } from "@ext/enterprise/events/socket/useGesSocketCredentials";
import BroadcastDialog from "@ext/enterprise/notifications/broadcast/components/BroadcastDialog";
import CatalogNotLoadedDialog from "@ext/enterprise/notifications/center/components/CatalogNotLoadedDialog";
import NotificationsPanel from "@ext/enterprise/notifications/center/components/NotificationsPanel";
import { showNotificationPopup } from "@ext/enterprise/notifications/center/components/showNotificationPopup";
import usePendingOpen from "@ext/enterprise/notifications/center/hooks/usePendingOpen";
import NotificationCenterClient from "@ext/enterprise/notifications/center/logic/NotificationCenterClient";
import {
	freshItems,
	hasMissingArticleLink,
	hasNotificationLocation,
	mayHaveUnread,
	notificationAccessKey,
	opensPopup,
	repositoryPath,
} from "@ext/enterprise/notifications/center/logic/notificationCenterLogic";
import { openNotificationTarget } from "@ext/enterprise/notifications/center/logic/notificationNavigation";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import { getNotificationArticlePathname } from "@ext/enterprise/notifications/getNotificationArticlePathname";
import { useHasObjectNotifications } from "@ext/enterprise/notifications/subscriptions/objectNotificationsTab";
import { openNotificationSettings } from "@ext/enterprise/notifications/subscriptions/openNotificationSettings";
import { useBranchCheckout } from "@ext/git/actions/Branch/BranchPanel/logic/useBranchCheckout";
import t from "@ext/localization/locale/translate";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import { configureWorkspacePermission, editCatalogPermission } from "@ext/security/logic/Permission/Permissions";
import { openAppSettings } from "@ext/settings/components/AppSettingsTrigger";
import { Level } from "@ext/settings/logic/settings";
import { toast } from "@ui-kit/Toast";
import { type RefObject, useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";

/** WebSocket only speeds the editor up; the counter and the reader's popups come from this poll. */
export const POLL_INTERVAL = 60_000;

const MAX_POPUPS = 3;
// Allow one missed poll before a module notification belongs only in history.
const MODULE_POPUP_MAX_AGE = 2 * POLL_INTERVAL;

type OpenRef = RefObject<(item: NotificationItem) => Promise<void>>;

const center = () => useNotificationCenterStore.getState();

export const NotificationCenter = () => {
	const getApiUrlCreator = useGetApiUrlCreator();
	const { gesUrl, userEmail } = useGesSocketCredentials();
	const workspacePath = WorkspaceService.current()?.path;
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
		center().setClient(
			isLogged ? new NotificationCenterClient(apiUrlCreator) : null,
			isLogged ? JSON.stringify([gesUrl, userEmail]) : undefined,
		);
	}, [isLogged, getApiUrlCreator, gesUrl, userEmail]);

	useEffect(() => {
		if (!isLogged) center().reset();
	}, [isLogged]);

	const { checkoutBranch, checkoutDialog } = useBranchCheckout();
	const open = useOpenNotification(checkoutBranch);
	useSummaryPolling(isLogged, open);
	useNotificationSocket(isLogged, open);
	useReadOnOpen(isLogged && summaryLoaded);
	usePendingOpen(isLogged, open);
	useOpenSubscriptionSettings(isLogged);

	if (!isLogged) return null;
	return (
		<>
			{checkoutDialog}
			<NotificationCenterPanel key={workspacePath} onOpen={(item) => void open.current(item)} />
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

const NotificationCenterPanel = ({ onOpen }: { onOpen: (item: NotificationItem) => void }) => {
	const workspace = WorkspaceService.current();
	const { isWeb, isTauri } = usePlatform();
	const hasNotificationClient = useNotificationCenterStore((s) => s.client !== null);
	const canConfigureWorkspace = PermissionService.useCheckPermission(configureWorkspacePermission, workspace?.path);
	const canEditWorkspaceCatalogs = PermissionService.useCheckPermission(editCatalogPermission, workspace?.path);
	const canEditAnyCatalog = PermissionService.useCheckAnyCatalogPermission(editCatalogPermission);
	const isEditorApp = isWeb || isTauri;
	const hasGes = !!workspace?.enterprise?.gesUrl;
	const canCompose = isEditorApp && hasGes && canConfigureWorkspace;
	const canManageSettings =
		hasNotificationClient && isEditorApp && hasGes && (canEditWorkspaceCatalogs || canEditAnyCatalog);
	const [composerOpen, setComposerOpen] = useState(false);
	const compose = () => {
		center().closePanel();
		setComposerOpen(true);
	};
	const openSettings = () => {
		center().closePanel();
		openAppSettings(Level.app, "notifications");
	};
	return (
		<>
			<NotificationsPanel
				onCompose={canCompose ? compose : undefined}
				onOpen={onOpen}
				onSettings={canManageSettings ? openSettings : undefined}
			/>
			{canCompose && composerOpen && <BroadcastDialog onClose={() => setComposerOpen(false)} />}
		</>
	);
};

const mayShowPopup = (item: NotificationItem, since: number) =>
	opensPopup(item) &&
	(item.type !== "module.published" ||
		Date.parse(item.createdAt) >= Math.max(since, Date.now() - MODULE_POPUP_MAX_AGE));

const receiveNotifications = (items: NotificationItem[], open: OpenRef, since = 0) => {
	for (const item of items) center().receive(item);
	const { handledPopupIds } = center();
	const shown = items
		.filter((item) => mayShowPopup(item, since) && !handledPopupIds.has(item.id))
		.slice(0, MAX_POPUPS);
	if (shown.length) center().markPopupsHandled(shown);
	for (const item of shown) {
		showNotificationPopup(item, (clicked) => void open.current(clicked));
	}
};

const routePath = (path: string) => new URL(path, new URL("/", window.location.href)).pathname.replace(/\/$/, "");

// The router is new on every render: timers and the socket must not restart with it.
export const useOpenNotification = (checkout: ReturnType<typeof useBranchCheckout>["checkoutBranch"]): OpenRef => {
	const router = useRouter();
	const pagePath = useArticlePropsStore((s) => s?.data?.pathname);
	const requestedPath = useArticlePropsStore((s) => s?.data?.requestedPath);
	const pageError = useArticlePropsStore((s) => s?.data?.errorCode);
	const pendingRead = useNotificationCenterStore((s) => s.pendingRead);
	useEffect(() => {
		if (!pendingRead || !router.path) return;
		const current = routePath(router.path);
		// The portal's global center sees the deployment prefix, while article data uses application-relative paths.
		const withinTarget = (path: string) =>
			path === pendingRead.path || (pendingRead.catalog && path.startsWith(`${pendingRead.path}/`));
		const relative =
			router.basePath && current.startsWith(`${router.basePath}/`)
				? current.slice(router.basePath.length)
				: current;
		const atTarget = current === pendingRead.path || relative === pendingRead.path;
		if (!atTarget && current === pendingRead.from) return;
		if (!withinTarget(current) && !withinTarget(relative)) {
			// Navigation and article data update independently.
			center().setPendingRead(null);
			return;
		}
		const loaded = pagePath && routePath(pagePath);
		const answered = pendingRead.catalog && atTarget && requestedPath ? routePath(requestedPath) : loaded;
		if (!loaded || !withinTarget(loaded) || (answered !== current && answered !== relative)) return;
		center().setPendingRead(null);
		if (!pageError) void center().setRead([pendingRead.id], true);
	}, [pendingRead, router.path, router.basePath, pagePath, requestedPath, pageError]);
	const open = async (item: NotificationItem) => {
		const store = center();
		store.pendingTarget?.abort();
		store.setPendingRead(null);
		if (hasMissingArticleLink(item)) return;
		const markRead = () => item.unread && void store.setRead([item.id], true);

		const navigate = async (pathname: string, readable: boolean, catalog = false) => {
			if (center().panelAnchor) store.closePanel();
			if (readable && item.unread && !item.deleted)
				store.setPendingRead({
					id: item.id,
					catalog,
					path: routePath(pathname),
					from: router.path ? routePath(router.path) : "",
				});
			await router.pushPath(pathname);
		};

		if (item.target) {
			if (!store.client) return;
			const readOnClick = item.publisherKind === "catalog.shared";
			if (readOnClick) markRead();
			const request = new AbortController();
			useNotificationCenterStore.setState({ pendingTarget: request });
			const unsubscribe = useNotificationCenterStore.subscribe((state) => {
				if ((store.panelAnchor && state.panelAnchor !== store.panelAnchor) || state.client !== store.client)
					request.abort();
			});
			try {
				const current = await store.client.getVisibleTarget(item.id, request.signal);
				if (request.signal.aborted || !current) return;
				if (!current.target) return store.setUnreachable(notificationAccessKey(item), "noAccess");
				// The destination may remount the center while it loads. Only the lookup belongs to the open panel.
				unsubscribe();
				store.closePanel(request.signal);
				const catalog = current.target.kind === "catalog";
				const opened = await openNotificationTarget(current.target, request.signal, (href) =>
					catalog ? navigate(href, !readOnClick, true) : router.pushPath(href),
				);
				if (!readOnClick && (opened === "handled" || (opened === "navigated" && !catalog))) markRead();
			} catch {
				if (!request.signal.aborted) toast(t("notifications.open-action-failed"), { status: "error" });
			} finally {
				unsubscribe();
				if (center().pendingTarget === request) useNotificationCenterStore.setState({ pendingTarget: null });
			}
			return;
		}
		if (!hasNotificationLocation(item)) {
			if (!item.articleUrl) return markRead();
			return navigate(getNotificationArticlePathname(item.articleUrl), true);
		}

		const resolveTarget = () => store.client?.resolve(item);
		let target = await resolveTarget();
		if (target?.kind === "checkout") {
			store.closePanel();
			if (!(await checkout(target.branch, undefined, target))?.ok) return;
			target = await resolveTarget();
			if (target?.kind === "checkout") return;
		}
		if (!target) return;
		if (target.kind === "catalogNotLoaded") {
			store.closePanel();
			return store.setCatalogNotLoaded({ item, catalogName: target.catalogName });
		}
		if (target.kind === "noAccess") return store.setUnreachable(notificationAccessKey(item), target.kind);

		store.setCatalogNotLoaded(null);
		if (target.kind === "catalog") {
			await navigate(target.pathname, false);
			return markRead();
		}
		return navigate(item.anchor ? `${target.pathname}#${item.anchor}` : target.pathname, target.kind === "article");
	};
	const ref = useRef(open);
	ref.current = open;
	return ref;
};

// Asked with the socket open too: an event handled by another GES replica reaches this page only this way.
export const useSummaryPolling = (enabled: boolean, open: OpenRef) => {
	const client = useNotificationCenterStore((state) => state.client);
	useEffect(() => {
		if (!enabled || !client) return;
		let active = true;
		let polling = false;
		let unreadRetry: { latest: number; cursor: string } | undefined;
		const poll = async () => {
			if (polling) return;
			polling = true;
			try {
				const summary = await center().refreshSummary();
				if (!summary || !active) return;
				const ordered = summary.latestDeliveryRevision !== undefined;
				const latest = summary.latestDeliveryRevision ?? summary.latestUnreadId ?? 0;
				const { lastDeliveryPosition } = center();
				// What is unread when the page opens is not news.
				if (lastDeliveryPosition === null) center().markSynced(latest);
				const newItems: NotificationItem[] = [];
				let caughtUp = false;
				if (lastDeliveryPosition !== null && latest > lastDeliveryPosition) {
					// Restart at the head if new arrivals changed the range while a page was unavailable.
					const cursor = unreadRetry?.latest === latest ? unreadRetry.cursor : undefined;
					let unread = await (ordered
						? client.history("deliveries", cursor ?? `${lastDeliveryPosition}:${latest}`)
						: client.history("arrivals", cursor));
					if (!active) return;
					const popupCandidates = new Set<number>();
					const collect = (items: NotificationItem[]) => {
						const { handledPopupIds } = center();
						for (const item of freshItems(items, lastDeliveryPosition)) {
							newItems.push(item);
							if (mayShowPopup(item, 0) && !handledPopupIds.has(item.id)) popupCandidates.add(item.id);
						}
					};
					while (unread) {
						collect(unread.items);
						const { panelAnchor, handledPopupIds } = center();
						const enoughPopups =
							!panelAnchor &&
							[...popupCandidates].filter((id) => !handledPopupIds.has(id)).length >= MAX_POPUPS;
						if (
							!unread.nextCursor ||
							(!ordered && Number(unread.nextCursor) <= lastDeliveryPosition) ||
							enoughPopups
						) {
							unreadRetry = undefined;
							caughtUp = true;
							break;
						}
						unreadRetry = { latest, cursor: unread.nextCursor };
						unread = await client.history(ordered ? "deliveries" : "arrivals", unread.nextCursor);
						if (!active) return;
					}
				}
				receiveNotifications([...new Map(newItems.map((item) => [item.id, item])).values()], open);
				if (caughtUp) center().markSynced(latest);
			} finally {
				polling = false;
			}
		};
		void poll();
		const timer = setInterval(() => void poll(), POLL_INTERVAL);
		return () => {
			active = false;
			clearInterval(timer);
		};
	}, [enabled, open, client]);
};

export const useNotificationSocket = (enabled: boolean, open: OpenRef) => {
	const { gesUrl, userEmail, token: wsToken } = useGesSocketCredentials();

	useEffect(() => {
		if (!enabled || !gesUrl || !userEmail || !wsToken) return;
		useGesEventsSocketStore.getState().connect(userEmail, gesUrl, wsToken);
		const connectedAt = Date.now();
		const onItem = (data: unknown) => {
			receiveNotifications(
				freshItems([data as NotificationItem], center().lastDeliveryPosition ?? 0),
				open,
				connectedAt,
			);
			void center().refreshSummary();
		};
		gesEventsSocket.on(NOTIFICATION_ITEM_EVENT, onItem);
		return () => {
			gesEventsSocket.off(NOTIFICATION_ITEM_EVENT, onItem);
		};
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
	const refPath = useArticlePropsStore((s) => (s?.data?.errorCode ? undefined : s?.data?.ref?.path));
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

export const useOpenSubscriptionSettings = (enabled: boolean) => {
	const { name } = useCurrentCatalog();
	const showObjectNotifications = useHasObjectNotifications();
	const refPath = useArticlePropsStore((s) => s?.data?.ref?.path);
	useEffect(() => {
		if (!enabled) return;
		const url = new URL(window.location.href);
		const target = url.searchParams.get("notificationSettings");
		if (target === "personal") {
			if (!PlatformServiceNew.isWeb && !PlatformServiceNew.isDesktop) return;
		} else if (!name || (target !== "catalog" && (target !== "article" || !refPath))) return;
		url.searchParams.delete("notificationSettings");
		window.history.replaceState(window.history.state, "", url);
		if (target === "personal") return openAppSettings(Level.app, "notifications");
		if (showObjectNotifications) openNotificationSettings(target === "catalog" ? "" : refPath);
	}, [enabled, name, refPath, showObjectNotifications]);
};
