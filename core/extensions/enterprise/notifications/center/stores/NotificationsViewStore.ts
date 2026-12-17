import type { NotificationsGrouping } from "@ext/enterprise/notifications/center/logic/notificationCenterLogic";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface NotificationsViewStore {
	grouping: NotificationsGrouping;
	setGrouping: (grouping: NotificationsGrouping) => void;
}

export const useNotificationsViewStore = create<NotificationsViewStore>()(
	persist(
		(set) => ({
			grouping: "none",
			setGrouping: (grouping) => set({ grouping }),
		}),
		{ name: "notifications-view", version: 1, storage: createJSONStorage(() => localStorage) },
	),
);
