import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { PlatformServiceNew } from "@core-ui/PlatformService";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import getCatalogNameWithoutCommitOid from "@ext/git/actions/Revisions/logic/utils/getCatalogNameWithoutCommitOid";
import t from "@ext/localization/locale/translate";
import type { SidebarItem } from "@ext/settings/components/AppSettingsSidebarTabsRenderer";
import useHasRemoteStorage from "@ext/storage/logic/utils/useHasRemoteStorage";
import { useNotificationPermissions } from "./useNotificationPermissions";

export const canConfigureObjectNotifications = (catalogName: string, hasGes: boolean, hasRemoteStorage: boolean) =>
	!!catalogName &&
	hasGes &&
	hasRemoteStorage &&
	(PlatformServiceNew.isWeb || PlatformServiceNew.isDesktop) &&
	catalogName === getCatalogNameWithoutCommitOid(catalogName);

export type ObjectNotificationTab = "notifications" | "notificationSubscribers";

export const isObjectNotificationTab = (tab: string): tab is ObjectNotificationTab =>
	tab === "notifications" || tab === "notificationSubscribers";

export const useObjectNotificationAccess = () => {
	const workspace = WorkspaceService.current();
	const catalogName = useCatalogPropsStore((s) => s.data?.name);
	const hasRemoteStorage = useHasRemoteStorage();
	const { canManagePersonalSubscription, canManageSubscribers } = useNotificationPermissions(catalogName);
	const showNotifications =
		canManagePersonalSubscription &&
		canConfigureObjectNotifications(catalogName, !!workspace?.enterprise?.gesUrl, hasRemoteStorage);
	return {
		showNotifications,
		showSubscribers: showNotifications && canManageSubscribers,
	};
};

export const useHasObjectNotifications = () => useObjectNotificationAccess().showNotifications;

export const objectNotificationTabs = (showSubscribers: boolean): SidebarItem[] => {
	const tabs: SidebarItem[] = [
		{ type: "title", key: "notification-settings", label: t("app-settings.tabs.notifications") },
		{
			type: "button",
			key: "notifications",
			icon: "bell-dot",
			label: t("notifications.subscriptions.my-subscription"),
		},
	];
	if (showSubscribers)
		tabs.push({
			type: "button",
			key: "notificationSubscribers",
			icon: "users",
			label: t("notifications.subscriptions.subscribers"),
		});
	return tabs;
};
