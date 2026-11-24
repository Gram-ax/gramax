import { requestGes } from "@ext/enterprise/errors/GesError";
import type {
	NotificationsFilterOptions,
	NotificationsFilters,
	NotificationsPage,
	NotificationsSummary,
	NotificationsTab,
} from "@ext/enterprise/notifications/center/types";

export const NOTIFICATIONS_PAGE_SIZE = 30;

// A GES that hangs instead of refusing must not hold the minute poll of every tab.
const GES_TIMEOUT_MS = 10_000;

export default class NotificationsApi {
	constructor(
		private _gesUrl: string,
		private _token: string,
	) {}

	summary(): Promise<NotificationsSummary> {
		return this._get("summary");
	}

	history(tab: NotificationsTab, cursor?: string, filters: NotificationsFilters = {}): Promise<NotificationsPage> {
		const params = new URLSearchParams({ tab, limit: String(NOTIFICATIONS_PAGE_SIZE) });
		if (cursor) params.set("cursor", cursor);
		if (filters.from) params.set("from", filters.from);
		if (filters.to) params.set("to", filters.to);
		if (filters.actors) params.set("actors", filters.actors.join(","));
		if (filters.catalogs) params.set("catalogs", filters.catalogs.join(","));
		return this._get(`history?${params}`);
	}

	filterOptions(): Promise<NotificationsFilterOptions> {
		return this._get("filters");
	}

	markRead(ids: number[], read: boolean): Promise<void> {
		return this._post("mark-read", { ids, read });
	}

	markAllRead(): Promise<void> {
		return this._post("mark-all-read", {});
	}

	readByObject(resourceId: string, path: string): Promise<void> {
		return this._post("read-by-object", { resourceId, path });
	}

	private async _get<T>(endpoint: string): Promise<T> {
		const res = await requestGes("GET", () =>
			fetch(this._url(endpoint), {
				headers: { Authorization: `Bearer ${this._token}` },
				signal: AbortSignal.timeout(GES_TIMEOUT_MS),
			}),
		);
		return (await res.json()) as T;
	}

	private async _post(endpoint: string, body: object): Promise<void> {
		await requestGes("POST", () =>
			fetch(this._url(endpoint), {
				method: "POST",
				headers: { Authorization: `Bearer ${this._token}`, "Content-Type": "application/json" },
				body: JSON.stringify(body),
				signal: AbortSignal.timeout(GES_TIMEOUT_MS),
			}),
		);
	}

	private _url(endpoint: string): string {
		return `${this._gesUrl}/enterprise/notifications/v2/${endpoint}`;
	}
}
