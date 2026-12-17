import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { PlatformServiceNew } from "@core-ui/PlatformService";
import type { NotificationSettingsModalProps } from "@ext/enterprise/components/NotificationSettingsModal";
import type AppSettingsEditor from "@ext/settings/components/AppSettingsEditor";
import { Level } from "@ext/settings/logic/settings";
import type { ComponentProps } from "react";

export const openNotificationSettings = (
	itemRefPath = "",
	onReturn?: () => void,
	itemActions?: NotificationSettingsModalProps["itemActions"],
) => {
	if (!PlatformServiceNew.isWeb && !PlatformServiceNew.isDesktop) return;
	const id = ModalToOpenService.addModal<NotificationSettingsModalProps>(ModalToOpen.NotificationSettings, {
		initialIsOpen: true,
		itemRefPath,
		itemActions,
		onClose: () => {
			ModalToOpenService.removeModal(id);
			onReturn?.();
		},
		onNavigateToParent: (path) => {
			ModalToOpenService.removeModal(id);
			openNotificationSettings(path, onReturn);
		},
	});
};

export const openPersonalNotificationSettings = (onReturn?: () => void) => {
	if (!PlatformServiceNew.isWeb && !PlatformServiceNew.isDesktop) return;
	const id = ModalToOpenService.addModal<ComponentProps<typeof AppSettingsEditor>>(ModalToOpen.AppSettings, {
		defaultLevel: Level.app,
		defaultAppTab: "notifications",
		onClose: () => {
			ModalToOpenService.removeModal(id);
			onReturn?.();
		},
	});
};
