/** biome-ignore-all lint/suspicious/noExplicitAny: it's ok */

import resolveModule from "@app/resolveModule/frontend";
import buildCqlQuery from "@ext/confluence/core/api/buildCqlQuery";
import type ConfluenceAPI from "@ext/confluence/core/api/model/ConfluenceAPI";
import type { GetSpacesOptions } from "@ext/confluence/core/api/model/ConfluenceAPI";
import type { Space, SpaceData, UserLink } from "@ext/confluence/core/api/model/ConfluenceAPITypes";
import type ConfluenceAttachment from "@ext/confluence/core/api/model/ConfluenceAttachment";
import type { ConfluenceArticle } from "@ext/confluence/core/model/ConfluenceArticle";
import type ConfluenceStorageData from "@ext/confluence/core/model/ConfluenceStorageData";
import ConfluenceServerError, {
	getConfluenceServerErrorReason,
} from "@ext/confluence/core/server/logic/ConfluenceServerError";
import {
	normalizeConfluenceServerUrl,
	resolveConfluenceServerUrl,
} from "@ext/confluence/core/server/logic/confluenceServerUrl";
import type ConfluenceServerSourceData from "@ext/confluence/core/server/model/ConfluenceServerSourceData.schema";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { SourceUser } from "@ext/git/actions/Source/SourceAPI";
import t from "@ext/localization/locale/translate";
import getStorageNameByData from "@ext/storage/logic/utils/getStorageNameByData";

export default class ConfluenceServerAPI implements ConfluenceAPI {
	constructor(protected _data: ConfluenceServerSourceData) {
		this._data = { ..._data, domain: normalizeConfluenceServerUrl(_data.domain) };
	}

	async healthcheck(): Promise<boolean> {
		const res = await this.getUser();
		return !!res;
	}

	async getPageData(title: string): Promise<{ id: string; link: string }> {
		const res = await this._api(`/rest/api/content?title=${title}`);
		if (res.status !== 200) return null;
		const data = res.body.results[0];
		return {
			id: data?.id,
			link: data?._links?.webui,
		};
	}

	async getSpaces(
		options: GetSpacesOptions = {
			type: "space",
			orderBy: "lastModified",
			sortDirection: "desc",
		},
	): Promise<Space[]> {
		const cql = buildCqlQuery(options);
		const url = `/rest/api/search?cql=${cql}`;
		const data = await this._api(url);

		return data.body?.results?.map((spaceData: SpaceData) => ({
			name: spaceData.space.name,
			id: spaceData.space.key,
			key: spaceData.space.id,
		}));
	}

	async getArticles(storageData: ConfluenceStorageData): Promise<any> {
		const format = "?expand=body.storage,ancestors";
		const data = await this._paginationApi(`/rest/api/space/${storageData.id}/content/page${format}`, 50);
		const articles: ConfluenceArticle[] = data.flat().map((result: any) => ({
			domain: this._data.domain,
			id: result.id,
			linkUi: result._links.webui,
			title: result.title,
			position: result.position,
			parentId: result.ancestors?.[result.ancestors.length - 1]?.id,
			parentType: "page",
			content: result.body.storage.value,
		}));
		return articles;
	}

	async getBlogs(storageData: ConfluenceStorageData): Promise<any> {
		const format = "?expand=body.storage";
		const data = await this._paginationApi(`/rest/api/space/${storageData.id}/content/blogpost${format}`, 50);
		const blogs: ConfluenceArticle[] = data.flat().map((result: any) => {
			return {
				domain: this._data.domain,
				id: result.id,
				linkUi: result._links.webui,
				title: result.title,
				content: result.body?.storage?.value,
			};
		});

		return blogs.reverse();
	}

	async getUserById(accountId: string): Promise<UserLink> {
		const res = await this._api(`/rest/api/user?key=${accountId}`);
		if (res.status !== 200) return null;
		const data = res.body;
		return {
			name: data.displayName,
			link: `${this._data.domain}/people/~${data.username}`,
		};
	}

	async getUser(): Promise<SourceUser> {
		const res = await this._api(`/rest/api/user/current`);
		return this._getUserFromResponse(res);
	}

	async checkConnection(): Promise<SourceUser> {
		const res = await this._api("/rest/api/user/current");
		if (res.status !== 200) {
			throw new ConfluenceServerError(
				getConfluenceServerErrorReason(res.status, res.cause),
				res.status,
				res.cause,
			);
		}
		const user = this._getUserFromResponse(res);
		if (!user) throw new ConfluenceServerError("invalid-response", res.status);
		return user;
	}

	private _getUserFromResponse(res: { status: number; body?: any }): SourceUser {
		const data = res.body;
		if (
			res.status !== 200 ||
			typeof data?.displayName !== "string" ||
			typeof data?.username !== "string" ||
			typeof data?.profilePicture?.path !== "string"
		)
			return null;
		return {
			name: data.displayName,
			email: "",
			username: data.username,
			avatarUrl: resolveConfluenceServerUrl(this._data.domain, data.profilePicture.path),
		};
	}

	async getPageAttachments(pageId): Promise<ConfluenceAttachment[]> {
		const data = await this._paginationApi(`/rest/api/content/${pageId}/child/attachment`);
		const attachments: ConfluenceAttachment[] = data.flat().map((result: any) => {
			return {
				id: result.id,
				title: result.title,
				mediaType: result.extensions.mediaType,
				fileSize: result.extensions.fileSize,
				downloadLink: result._links.download,
			};
		});
		return attachments;
	}

	async getAttachmentData(fileName, articleId): Promise<ConfluenceAttachment> {
		const res = await this._api(
			`/rest/api/content/${articleId}/child/attachment?filename=${encodeURIComponent(fileName)}`,
		);
		if (res.status !== 200) return null;
		const data = res.body?.results[0];
		if (!data) return;
		return {
			id: data.id,
			title: data.title,
			mediaType: data.extensions.mediaType,
			fileSize: data.extensions.fileSize,
			downloadLink: data._links.download,
			webui: data._links.webui,
		};
	}

	async downloadAttachment(downloadLink: string): Promise<Blob> {
		const res = await this._api(downloadLink);
		if (res.body instanceof Uint8Array) {
			return new Blob([res.body as unknown as ArrayBuffer], { type: "application/octet-stream" });
		}
		const values = { status: String(res.status) };
		throw new DefaultError(t("confluence.error.http-2", values), null, {
			messageTemplate: { key: "confluence.error.http-2", values },
		});
	}

	async isCredentialsValid() {
		const res = await this._api(`/rest/api/user/current`);
		return !(res.status === 401 || res.status === 403);
	}

	async removeExpiredCredentials(): Promise<string> {
		if (await this.isCredentialsValid()) return null;
		return getStorageNameByData(this._data);
	}

	async assertStorageExist(): Promise<void> {
		// empty
	}

	private async _paginationApi(url: string, limit?: number): Promise<any[]> {
		const result = [];
		const firstPageUrl = `${url}${limit ? `&limit=${limit}` : ""}`;

		const res = await this._api(firstPageUrl);
		if (res.status !== 200) throw new Error(`${t("confluence.error.http")} ${res.status}`);

		const json = res.body;

		result.push(json.results);

		let nextPageUrl = json._links?.next;

		while (nextPageUrl) {
			const res = await this._api(nextPageUrl);
			if (res.status !== 200) throw new Error(`${t("confluence.error.http")} ${res.status}`);
			const pageJson = res.body;

			result.push(...pageJson.results);

			nextPageUrl = pageJson._links?.next;
		}

		return result;
	}

	private async _api(url: string): Promise<{ status: number; body?: any; cause?: Error }> {
		const requestUrl = resolveConfluenceServerUrl(this._data.domain, url);
		if (new URL(requestUrl).origin !== new URL(this._data.domain).origin) {
			throw new ConfluenceServerError("invalid-response", 200);
		}
		try {
			const res = await resolveModule("httpFetch")(requestUrl, {
				headers: {
					Authorization: `Bearer ${this._data.token}`,
				},
			});

			if (!res.body) {
				return { status: res.status, body: null };
			}

			const contentType = res.headers.get("content-type");
			const body =
				contentType?.includes("application/json") || contentType?.includes("text")
					? this._safeJsonParse(await res.text())
					: new Uint8Array(await res.arrayBuffer());

			return {
				status: res.status,
				body: body,
			};
		} catch (error) {
			if (
				typeof error !== "string" &&
				!(
					error instanceof Error &&
					(["AbortError", "TimeoutError"].includes(error.name) ||
						/fetch|network|connection|certificate|dns|timed?\s*out|timeout|error sending request|^Request cancell?ed$/i.test(
							error.message,
						))
				)
			)
				throw error;
			return {
				status: 0,
				cause: typeof error === "string" ? new Error(error) : error,
			};
		}
	}

	private _safeJsonParse(data: string) {
		try {
			return JSON.parse(data);
		} catch (error) {
			if (!(error instanceof SyntaxError)) throw error;
			return null;
		}
	}
}
