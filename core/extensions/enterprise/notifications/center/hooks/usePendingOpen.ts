import catalogSubject from "@core/Operations/catalogSubject";
import Workspace from "@core-ui/ContextServices/Workspace";
import useOperation from "@core-ui/Operations/useOperation";
import { hasNotificationLocation } from "@ext/enterprise/notifications/center/logic/notificationCenterLogic";
import { takePendingOpen, usePendingNotificationOpen } from "@ext/enterprise/notifications/center/logic/pendingOpen";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import { type RefObject, useEffect } from "react";

const usePendingOpen = (enabled: boolean, open: RefObject<(item: NotificationItem) => Promise<void>>) => {
	const pending = usePendingNotificationOpen((state) => state.value);
	const client = useNotificationCenterStore((state) => state.client);
	const workspacePath = Workspace.current()?.path;
	const subject = enabled && pending && workspacePath ? catalogSubject(workspacePath, pending.catalogName) : null;
	const clone = useOperation("clone", subject);
	const status = clone?.status;
	useEffect(() => {
		if (!enabled || !pending || !client) return;
		if (status && status !== "done") return;
		let active = true;
		const resume = async () => {
			const { item, catalogName } = pending;
			if (!hasNotificationLocation(item)) return;
			const target = await client.resolve(item);
			if (!active || !target || target.kind === "catalogNotLoaded") return;
			const held = usePendingNotificationOpen.getState().value;
			if (held !== pending || !takePendingOpen(catalogName)) return;
			useNotificationCenterStore.getState().setCatalogNotLoaded(null);
			await open.current(item);
		};
		void resume();
		return () => {
			active = false;
		};
	}, [enabled, pending, client, status, open]);
};

export default usePendingOpen;
