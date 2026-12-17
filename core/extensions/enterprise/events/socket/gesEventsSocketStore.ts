import type { NotificationMessage } from "@ext/enterprise/events/socket/GesEventsSocket";
import { gesEventsSocket } from "@ext/enterprise/events/socket/GesEventsSocket";
import { create } from "zustand";

interface GesEventsSocketStore {
	connectionState: number | null;
	userEmail: string | null;
	gesUrl: string | null;

	connect: (userEmail: string, gesUrl: string, token: string) => void;
	disconnect: () => void;
	onNotification: (callback: (notification: NotificationMessage) => void) => () => void;
}

export const useGesEventsSocketStore = create<GesEventsSocketStore>((set) => {
	const handleConnect = () => {
		set({ connectionState: WebSocket.OPEN });
	};

	const handleDisconnect = () => {
		set({ connectionState: WebSocket.CLOSED });
	};

	if (typeof window !== "undefined") {
		gesEventsSocket.on("connect", handleConnect);
		gesEventsSocket.on("disconnect", handleDisconnect);
	}

	return {
		connectionState: gesEventsSocket.getState(),
		userEmail: null,
		gesUrl: null,

		connect: (userEmail, gesUrl, token) => {
			set({ userEmail, gesUrl });
			gesEventsSocket.connect(gesUrl, token);
		},

		disconnect: () => {
			gesEventsSocket.disconnect();
			set({ userEmail: null, gesUrl: null });
		},

		onNotification: (callback) => {
			gesEventsSocket.on("notification", callback);
			return () => {
				gesEventsSocket.off("notification", callback);
			};
		},
	};
});

// Selectors
export const useGesEventsSocketConnection = () =>
	useGesEventsSocketStore((state) => state.connectionState === WebSocket.OPEN);
export const useGesEventsSocketState = () => useGesEventsSocketStore((state) => state.connectionState);
