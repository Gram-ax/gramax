import { ItemType } from "@core/FileStructue/Item/ItemType";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { useItemLinks } from "@core-ui/stores/ItemLinksStore/ItemLinksStore.provider";
import getArticleItemLink from "@ext/article/LinkCreator/logic/getArticleItemLink";
import { ObjectNotificationSettings } from "@ext/enterprise/notifications/subscriptions/ObjectNotificationSettings";
import {
	isObjectNotificationTab,
	type ObjectNotificationTab,
	objectNotificationTabs,
	useObjectNotificationAccess,
} from "@ext/enterprise/notifications/subscriptions/objectNotificationsTab";
import { useObjectSubscriptionDraft } from "@ext/enterprise/notifications/subscriptions/useObjectSubscriptionDraft";
import { useSubscriptionSettings } from "@ext/enterprise/notifications/subscriptions/useSubscriptionSettings";
import PropsEditor from "@ext/item/actions/propsEditor/components/PropsEditor";
import type { PropsEditorTarget } from "@ext/item/actions/propsEditor/logic/usePropsEditorSubmit";
import t from "@ext/localization/locale/translate";
import type { CategoryLink } from "@ext/navigation/NavigationLinks";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import {
	configureCatalogPermission,
	editCatalogContentPermission,
	editCatalogPermission,
} from "@ext/security/logic/Permission/Permissions";
import AppSettingsEditor from "@ext/settings/components/AppSettingsEditor";
import { AppSettingsSidebarTabsRenderer } from "@ext/settings/components/AppSettingsSidebarTabsRenderer";
import { useSettingsCloseGuard } from "@ext/settings/components/useSettingsCloseGuard";
import { Level } from "@ext/settings/logic/settings";
import { useIsStorageConnected } from "@ext/storage/logic/utils/useStorage";
import { Button } from "@ui-kit/Button";
import { SettingsWindow } from "@ui-kit/SettingsWindow";
import { useState } from "react";
export interface NotificationSettingsModalProps {
	initialIsOpen?: boolean;
	onClose?: () => void;
	onNavigateToParent?: (itemRefPath: string) => void;
	itemRefPath: string;
	itemActions?: Pick<PropsEditorTarget, "onExpandedChange" | "setItemLink">;
}

const SubscriptionOnlyDialog = (props: NotificationSettingsModalProps) => {
	const state = useSubscriptionSettings(props.itemRefPath);
	return <ObjectNotificationSettings {...props} state={state} />;
};

const SubscriptionSettingsWindow = (props: NotificationSettingsModalProps) => {
	const [section, setSection] = useState<ObjectNotificationTab>("notifications");
	const draft = useObjectSubscriptionDraft(props.itemRefPath, true);
	const guard = useSettingsCloseGuard({
		isDirty: draft.dirty,
		onClose: props.onClose,
		onDiscard: () => {},
	});
	return (
		<SettingsWindow
			confirmationDialog={guard.confirmationDialog}
			mainContent={
				<ObjectNotificationSettings
					{...props}
					embeddedSaveButton={
						<Button
							disabled={!draft.dirty || draft.unavailable}
							onClick={async () => {
								if (await draft.saveChanges()) guard.close();
							}}
							type="button"
						>
							{t("save")}
						</Button>
					}
					section={section}
					state={draft.state}
				/>
			}
			onClose={guard.close}
			onDialogOpenChange={(open) => {
				if (!draft.state.saving) guard.onDialogOpenChange(open);
			}}
			open={guard.open}
			sidebarTabs={
				<AppSettingsSidebarTabsRenderer
					active={section}
					items={objectNotificationTabs(true)}
					onChange={(key) => {
						if (isObjectNotificationTab(key)) setSection(key);
					}}
				/>
			}
			startOnPage
			title={t("app-settings.tabs.notifications")}
		/>
	);
};

// Editors can manage their subscription even when they cannot open the object's editing tabs.
const NotificationSettingsModal = (props: NotificationSettingsModalProps) => {
	const { itemRefPath, onClose } = props;
	const catalog = useCatalogPropsStore((s) => s.data);
	const workspacePath = WorkspaceService.current()?.path;
	const readOnly = PageDataContextService.value.conf.isReadOnly;
	const canEdit = PermissionService.useCheckPermission(editCatalogContentPermission, workspacePath, catalog?.name);
	const canConfigure = PermissionService.useCheckPermission(configureCatalogPermission, workspacePath, catalog?.name);
	const canCreateCatalog = PermissionService.useCheckPermission(editCatalogPermission, workspacePath);
	const connected = useIsStorageConnected();
	const links = useItemLinks();
	const { showNotifications, showSubscribers } = useObjectNotificationAccess();
	if (!showNotifications) return null;
	if (!readOnly && !itemRefPath && (canConfigure || (canCreateCatalog && !connected)))
		return <AppSettingsEditor defaultCatalogTab="notifications" defaultLevel={Level.catalog} onClose={onClose} />;

	const link = itemRefPath && getArticleItemLink(links, itemRefPath);
	if (
		!readOnly &&
		canEdit &&
		link &&
		link.ref.path === itemRefPath &&
		!link.options?.isHasErrorCode &&
		!catalog?.behavior.limitedActions
	) {
		const category = link.type === ItemType.category;
		if (!(category && catalog?.behavior.readOnlyTopCategories && links.includes(link))) {
			return (
				<PropsEditor
					{...props.itemActions}
					initialTab="notifications"
					isCategory={category && (link as CategoryLink).items.length > 0}
					itemLink={link}
					onClose={onClose}
				/>
			);
		}
	}
	return showSubscribers ? <SubscriptionSettingsWindow {...props} /> : <SubscriptionOnlyDialog {...props} />;
};
export default NotificationSettingsModal;
