import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type Url from "@core-ui/ApiServices/Types/Url";
import type {
	BroadcastArticleOption,
	BroadcastAvailability,
	BroadcastGroup,
	BroadcastPreviewResult,
	BroadcastProblem,
	BroadcastRequest,
	BroadcastStatus,
	SendBroadcastRequest,
	SendBroadcastResult,
} from "@ext/enterprise/notifications/broadcast/types";
import type { SubscriberCandidate } from "../subscriptions/types";

export default class BroadcastClient {
	constructor(private _api: ApiUrlCreator) {}

	async availability(catalogName: string): Promise<BroadcastAvailability> {
		return (
			(await this._get<BroadcastAvailability>(this._api.getBroadcastAvailability(catalogName))) ?? {
				status: "unavailable",
			}
		);
	}

	async groups(catalogName: string, query: string): Promise<BroadcastGroup[]> {
		return (await this._get<BroadcastGroup[]>(this._api.getBroadcastGroups(catalogName, query))) ?? [];
	}

	async users(catalogName: string, query: string): Promise<SubscriberCandidate[]> {
		return (await this._get<SubscriberCandidate[]>(this._api.getBroadcastUsers(catalogName, query))) ?? [];
	}

	async articles(catalogName: string): Promise<BroadcastArticleOption[]> {
		return (await this._get<BroadcastArticleOption[]>(this._api.getBroadcastArticles(catalogName))) ?? [];
	}

	preview(request: BroadcastRequest): Promise<BroadcastPreviewResult | BroadcastProblem | null> {
		return this._post(this._api.previewBroadcast(), request);
	}

	status(catalogName: string, operationId: string): Promise<BroadcastStatus | null> {
		return this._get(this._api.getBroadcastStatus(catalogName, operationId));
	}

	send(request: SendBroadcastRequest): Promise<SendBroadcastResult | null> {
		return this._post(this._api.sendBroadcast(), request);
	}

	private async _get<T>(url: Url): Promise<T | null> {
		try {
			const res = await FetchService.fetch<T>(url, undefined, MimeTypes.json, Method.GET, false);
			return res.ok ? ((await res.json()) ?? null) : null;
		} catch {
			return null;
		}
	}

	private async _post<T>(url: Url, body: object): Promise<T | null> {
		try {
			const res = await FetchService.fetch<T>(url, JSON.stringify(body), MimeTypes.json, Method.POST, false);
			return res.ok ? ((await res.json()) ?? null) : null;
		} catch {
			return null;
		}
	}
}
