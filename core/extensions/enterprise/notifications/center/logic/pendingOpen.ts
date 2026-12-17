import type { CatalogNotLoaded } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import { create } from "zustand";

const KEY = "notifications.pending-open";

const readPendingOpen = (): CatalogNotLoaded | null => {
	try {
		const raw = window.sessionStorage.getItem(KEY);
		return raw ? (JSON.parse(raw) as CatalogNotLoaded) : null;
	} catch {
		return null;
	}
};

export const usePendingNotificationOpen = create<{ value: CatalogNotLoaded | null }>(() => ({
	value: readPendingOpen(),
}));
export const savePendingOpen = (value: CatalogNotLoaded) => {
	try {
		window.sessionStorage.setItem(KEY, JSON.stringify(value));
	} catch {}
	usePendingNotificationOpen.setState({ value });
};

export const takePendingOpen = (catalogName: string): CatalogNotLoaded | null => {
	const value = usePendingNotificationOpen.getState().value ?? readPendingOpen();
	if (!value || value.catalogName !== catalogName) return null;
	usePendingNotificationOpen.setState({ value: null });
	try {
		window.sessionStorage.removeItem(KEY);
	} catch {}
	return value;
};
