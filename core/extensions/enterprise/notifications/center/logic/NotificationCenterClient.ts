import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type Url from "@core-ui/ApiServices/Types/Url";
import type {
	NotificationItem,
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

	history(
		tab: NotificationsTab | "arrivals" | "deliveries",
		cursor?: string,
		filters?: NotificationsFilters,
	): Promise<NotificationsPage | null> {
		return this._get(this._api.getNotificationsHistory(tab, cursor, filters), false);
	}

	async getVisibleTarget(id: number, signal: AbortSignal) {
		const page = await this._get<NotificationsPage>(
			this._api.getNotificationsHistory("all", undefined, {}, id),
			true,
			signal,
		);
		return page && { target: page.items.find((item) => item.id === id)?.target };
	}

	/** Use the same visibility query as opening a card, bounded to the server's 50-ID limit. */
	async visibleIds(ids: readonly number[]): Promise<number[] | null> {
		const visible: number[] = [];
		for (let i = 0; i < ids.length; i += 50) {
			const page = await this._get<NotificationsPage>(
				this._api.getNotificationsHistory("all", undefined, {}, ids.slice(i, i + 50)),
				false,
			);
			if (!page) return null;
			visible.push(...page.items.map((item) => item.id));
		}
		return visible;
	}

	filterOptions(): Promise<NotificationsFilterOptions | null> {
		return this._get(this._api.getNotificationFilterOptions(), false);
	}

	resolve(
		item: Pick<NotificationItem, "resourceId" | "path" | "branch" | "type" | "publishedCommit" | "scope">,
	): Promise<NotificationTarget | null> {
		const broadcast = item.type === "broadcast";
		return this._get(
			this._api.resolveNotification(
				item.resourceId,
				item.path,
				broadcast ? item.branch : undefined,
				broadcast ? item.publishedCommit : undefined,
				item.scope === "catalog" ? "catalog" : undefined,
			),
			true,
		);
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

	private async _get<T>(url: Url, notifyError: boolean, signal?: AbortSignal): Promise<T | null> {
		try {
			const res = await FetchService.fetch<T>(
				url,
				undefined,
				MimeTypes.json,
				Method.GET,
				notifyError,
				undefined,
				signal,
			);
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
