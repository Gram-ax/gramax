import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type Url from "@core-ui/ApiServices/Types/Url";
import type {
	NotificationsFilterOptions,
	NotificationsFilters,
	NotificationsPage,
	NotificationsSummary,
	NotificationsTab,
	NotificationTarget,
} from "@ext/enterprise/notifications/center/types";

// Commands, never GES: a portal reader's token stays on the server. Only a click raises the error dialog.
export default class NotificationCenterClient {
	constructor(private _api: ApiUrlCreator) {}

	summary(): Promise<NotificationsSummary | null> {
		return this._get(this._api.getNotificationsSummary(), false);
	}

	history(tab: NotificationsTab, cursor?: string, filters?: NotificationsFilters): Promise<NotificationsPage | null> {
		return this._get(this._api.getNotificationsHistory(tab, cursor, filters), false);
	}

	filterOptions(): Promise<NotificationsFilterOptions | null> {
		return this._get(this._api.getNotificationFilterOptions(), false);
	}

	resolve(resourceId: string, path: string): Promise<NotificationTarget | null> {
		return this._get(this._api.resolveNotification(resourceId, path), true);
	}

	markRead(ids: number[], read: boolean): Promise<boolean> {
		return this._post(this._api.markNotificationsRead(), true, { ids, read });
	}

	markAllRead(): Promise<boolean> {
		return this._post(this._api.markAllNotificationsRead(), true);
	}

	readArticle(catalogName: string, articlePath: string): Promise<boolean> {
		return this._post(this._api.readArticleNotifications(catalogName, articlePath), false);
	}

	private async _get<T>(url: Url, notifyError: boolean): Promise<T | null> {
		try {
			const res = await FetchService.fetch<T>(url, undefined, MimeTypes.json, Method.GET, notifyError);
			return res.ok ? ((await res.json()) ?? null) : null;
		} catch {
			return null;
		}
	}

	private async _post(url: Url, notifyError: boolean, body?: object): Promise<boolean> {
		try {
			const res = await FetchService.fetch(
				url,
				body && JSON.stringify(body),
				MimeTypes.json,
				Method.POST,
				notifyError,
			);
			return res.ok;
		} catch {
			return false;
		}
	}
}
