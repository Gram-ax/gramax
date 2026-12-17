import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import type { NotificationSettingsModalProps } from "@ext/enterprise/components/NotificationSettingsModal";
import { NotificationSettingsView } from "@ext/enterprise/notifications/subscriptions/NotificationSettingsView";
import { useNotificationPermissions } from "@ext/enterprise/notifications/subscriptions/useNotificationPermissions";
import type { useSubscriptionSettings } from "@ext/enterprise/notifications/subscriptions/useSubscriptionSettings";
import type { ReactNode } from "react";
import type { ObjectNotificationTab } from "./objectNotificationsTab";
export const ObjectNotificationSettings = ({
	state,
	...props
}: NotificationSettingsModalProps & {
	state: ReturnType<typeof useSubscriptionSettings>;
	embeddedSaveButton?: ReactNode;
	section?: ObjectNotificationTab;
}) => {
	const catalogName = useCatalogPropsStore((store) => store.data?.name);
	const { canManageSubscribers } = useNotificationPermissions(catalogName);
	return <NotificationSettingsView {...props} {...state} canManageSubscribers={canManageSubscribers} />;
};
