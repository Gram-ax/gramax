import type { CatalogNotLoaded } from "@ext/enterprise/notifications/center/NotificationCenterStore";

const KEY = "notifications.pending-open";

/** Loading a catalog reloads the page: the notification to open waits in the session until its catalog opens. */
export const savePendingOpen = (value: CatalogNotLoaded) => {
	try {
		window.sessionStorage.setItem(KEY, JSON.stringify(value));
	} catch {}
};

export const takePendingOpen = (catalogName: string): CatalogNotLoaded | null => {
	try {
		const raw = window.sessionStorage.getItem(KEY);
		if (!raw) return null;
		const value = JSON.parse(raw) as CatalogNotLoaded;
		if (value.catalogName !== catalogName) return null;
		window.sessionStorage.removeItem(KEY);
		return value;
	} catch {
		return null;
	}
};
