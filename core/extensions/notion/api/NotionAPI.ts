/** biome-ignore-all lint/suspicious/noExplicitAny: it's osk */

import resolveModule from "@app/resolveModule/frontend";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { SourceAPI, SourceUser } from "@ext/git/actions/Source/SourceAPI";
import t from "@ext/localization/locale/translate";
import { logError, logWarn } from "@ext/loggers/opentelemetry";
import type NotionSourceData from "@ext/notion/model/NotionSourceData";
import type { NotionBlock, NotionPage } from "@ext/notion/model/NotionTypes";
import getStorageNameByData from "@ext/storage/logic/utils/getStorageNameByData";

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

export default class NotionAPI implements SourceAPI {
	constructor(
		protected _data: NotionSourceData,
		private _authServiceUrl?: string,
	) {}

	async healthcheck(): Promise<boolean> {
		return true;
	}

	async getContent(pageId: string): Promise<NotionBlock[]> {
		const res = await this._paginationApi(`blocks/${pageId}/children`);
		if (res.status !== 200) {
			logWarn("notion-content-fetch-failed", undefined, { status: res.status });
			return [];
		}
		return res.body;
	}

	async getAllPages(): Promise<NotionPage[]> {
		await this._checkVPN();
		const res = await this._paginationApi("search", "POST");
		if (res.status !== 200) throw new Error(`${res.status} ${JSON.stringify(res.body, null, 2)}`);
		return res.body;
	}

	async downloadAttachment(downloadLink: string) {
		const res = await this._api(downloadLink);
		if (res.status !== 200) throw new Error(`${res.status} ${JSON.stringify(res.body)}`);

		return {
			blob: new Blob([res.body], { type: "application/octet-stream" }),
			contentType: res.contentType,
		};
	}

	async removeExpiredCredentials(): Promise<string> {
		if (await this.isCredentialsValid()) return null;
		return getStorageNameByData(this._data);
	}

	async isCredentialsValid(): Promise<boolean> {
		try {
			const res = await this._api("users");
			if (res.body.message === "API token is invalid.") return false;
		} catch {
			/* empty */
		}
		return true;
	}

	getUser(): Promise<SourceUser> {
		return;
	}

	async assertStorageExist() {
		// empty
	}

	private async _checkVPN() {
		const res = await this._api("users");
		if (res.body.message === "This user's account is restricted from accessing the public API.")
			throw new DefaultError(
				t("unsupported-elements.notion.region-restricted.message"),
				null,
				{},
				null,
				t("unsupported-elements.notion.region-restricted.title"),
			);
	}

	private async _paginationApi(url: string, method: string = "GET", limit?: number) {
		const result = [];
		let nextCursor: string;

		do {
			const isGet = method === "GET";
			const requestUrl = isGet
				? `${url}${nextCursor ? `?start_cursor=${nextCursor}` : ""}${
						limit ? `${nextCursor ? "&" : "?"}page_size=${limit}` : ""
					}`
				: url;

			const requestBody = !isGet
				? JSON.stringify({
						...(nextCursor && { start_cursor: nextCursor }),
						...(limit && { page_size: limit }),
					})
				: null;
			const res = await this._api(requestUrl, method, requestBody);
			if (res.status !== 200) return res;

			const json = res.body;
			result.push(...json.results);

			nextCursor = json?.next_cursor;
		} while (nextCursor);

		return { status: 200, body: result };
	}

	private async _api(
		url: string,
		method = "GET",
		requestBody?,
	): Promise<{ status: number; body?: any; contentType?: string }> {
		const isNotionApi = !url.startsWith("http");
		const requestUrl = isNotionApi ? `https://api.notion.com/v1/${url}` : url;
		const fetchOptions: RequestInit = {
			method,
			...(isNotionApi && {
				headers: {
					Authorization: `Bearer ${this._data.token}`,
					"Content-Type": "application/json",
					"Notion-Version": "2022-06-28",
				},
				...(requestBody && { body: requestBody }),
			}),
		};

		for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
			try {
				const res = await resolveModule("httpFetch")(requestUrl, fetchOptions);
				const status = res.status;
				const contentType = res.headers.get("content-type") ?? undefined;
				const body = contentType?.includes("application/json")
					? await res.json()
					: new Uint8Array(await res.arrayBuffer());
				if (status !== null && status !== 429) {
					return {
						status,
						body,
						contentType,
					};
				}
			} catch (error) {
				logError("notion-request-attempt-failed", error, { attempt: attempt + 1 });
			}
			await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
		}

		return { status: 500, body: "Internal Server Error" };
	}
}
