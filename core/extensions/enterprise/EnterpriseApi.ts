import { stripMarkup } from "@components/Atoms/RichText/parseRichText";
import { type AiAgentModelsResponse, parseAiAgentModelsResponse } from "@ext/agent/llm/agentLlmModel";
import type {
	QuizAnswerCreate,
	QuizTestCreate,
} from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import { GesError, gesErrorCodeByStatus, requestGes } from "@ext/enterprise/errors/GesError";
import { EnterpriseErrorCode } from "@ext/enterprise/errors/getEnterpriseErrors";
import type {
	HistoryTab,
	NotificationsFilterOptions,
	NotificationsFilters,
	NotificationsPage,
	NotificationsSummary,
} from "@ext/enterprise/notifications/center/types";
import type {
	AvailableCatalog,
	CatalogTitleCheckRequest,
	CatalogTitleCheckResult,
} from "@ext/enterprise/types/AvailableCatalog";
import type UserSettings from "@ext/enterprise/types/UserSettings";
import type { EnterpriseWorkspaceConfig } from "@ext/enterprise/types/UserSettings";
import type { CatalogRepositoryNameResponse } from "@ext/enterpriseCommon/logic/Catalog/InitNewCatalogResult";
import RepositoryAlreadyExistsError from "@ext/enterpriseCommon/logic/Catalog/RepositoryAlreadyExistsError";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import httpCause from "@ext/errorHandlers/logic/httpCause";
import t from "@ext/localization/locale/translate";
import { logError, logWarn } from "@ext/loggers/opentelemetry";
import type { CheckAnswer, QuizUser } from "@ext/markdown/elements/answer/types";
import { QuizRequestError, quizServerErrorCodes } from "@ext/quiz/logic/QuizRequestError";
import {
	quizAnswersSchema,
	quizAttemptSchema,
	quizLatestSchema,
	quizSubmissionSchema,
} from "@ext/quiz/logic/quizResponseSchemas";
import type {
	QuizAttemptState,
	QuizLatestState,
	QuizSubmissionResult,
	StoredQuizSettings,
} from "@ext/quiz/models/types";
import type UserInfo from "@ext/security/logic/User/UserInfo";
import type Theme from "@ext/Theme/Theme";
import type { WorkspaceLayoutItem } from "@ext/workspace/WorkspaceConfig";
import type { CheckChunk, CheckSuggestion } from "@ics/gx-vector-search";
import { z } from "zod";
import type { AccessTokenItem } from "../enterpriseCommon/components/accessTokens/types/AccessTokensComponentTypes";
import type {
	BroadcastDraft,
	BroadcastGroup,
	BroadcastPreview,
	BroadcastStatus,
	SendBroadcastRequest,
	SendBroadcastResult,
} from "./notifications/broadcast/types";
import type {
	PersonalSubscriptionChannels,
	Subscriber,
	SubscriberCandidate,
	SubscriptionChannelChange,
	SubscriptionSelection,
	SubscriptionState,
	SubscriptionTarget,
} from "./notifications/subscriptions/types";
import { databaseNotConfigured } from "./notifications/subscriptions/types";
import { EnterpriseAuthResult } from "./types/EnterpriseAuthResult";

export type QuizAnswerSaveStatus = "saved" | "exists" | QuizSubmissionResult;

export type CatalogRepositoryNameQuery = { group?: string } & ({ catalogTitle: string } | { repositoryName: string });

export type CatalogRepositoryNameRequest = CatalogRepositoryNameQuery & { localCatalogRepositoryNames: string[] };

export type ResponseError = {
	code: number;
	message: string;
};

type GesResult<T> = { data?: T; cause?: Error };
export type AiAgentHealthcheckVerdict = "available" | "unavailable" | "failed";

const AI_AGENT_REFUSED_STATUSES = [401, 402, 403];

export interface ScheduleDto {
	targetBranch: string;
	mrCreatedAt: string;
	mrCreator: string;
	runAt: string;
	message: string | null;
	status: "scheduled" | "running" | "done" | "failed" | "cancelled";
	result: string | null;
	/** The branch commit the server checked before publishing. */
	sourceSha: string | null;
	/** Asked with a head: whether the publication holds that head (it is the checked commit or an ancestor). */
	headPublished?: boolean | null;
}

/** Another branch's waiting publication into the main branch. */
export interface SchedulePlanDto {
	sourceBranch: string;
	runAt: string;
	/** The name of the plan's author. */
	author: string;
}

export interface ScheduleView {
	schedule: ScheduleDto | null;
	/** Plans go only into the catalog's protected main branch; `null` when it has none. */
	mainBranch: string | null;
	/** IANA zone of the server: the date and time of a schedule are entered and shown in it. */
	timeZone: string;
	plans: SchedulePlanDto[];
}

type EnterpriseUserData = {
	info?: UserInfo;
	expiresAt?: number;
	workspacePermissions?: string[];
	catalogsPermissions?: {
		resourceId: string;
		permissions: string[];
		props: { branches?: string[]; mainBranch: string; mainBranchProtected: boolean };
	}[];
};

const AVAILABLE_CATALOGS_TIMEOUT_MS = 10000;
const NOTIFICATIONS_TIMEOUT_MS = 10_000;
const NOTIFICATIONS_PAGE_SIZE = 30;

class EnterpriseApi {
	constructor(private _gesUrl: string) {}

	async previewSubscribers(
		token: string,
		target: SubscriptionTarget,
		subscribers: Subscriber[],
	): Promise<Subscriber[]> {
		return (await this._postNotifications(token, "subscriptions/preview", { ...target, subscribers })).json();
	}

	async subscriptionSettingsLoadFailure(error: unknown): Promise<{ reason: typeof databaseNotConfigured }> {
		if (error instanceof GesError && error.code === "not-found") {
			const response = await fetch(`${this._gesUrl}/enterprise/data-provider-health`, {
				signal: AbortSignal.timeout(NOTIFICATIONS_TIMEOUT_MS),
			}).catch(() => null);
			if (response?.status === 503 && (await response.json().catch(() => null))?.reason === databaseNotConfigured)
				return { reason: databaseNotConfigured };
		}
		throw error;
	}

	getSubscriptionState(token: string, target: SubscriptionTarget): Promise<SubscriptionState> {
		return this._getNotifications(token, `subscriptions/state?${new URLSearchParams(target)}`);
	}

	async saveSubscription(
		token: string,
		target: SubscriptionTarget,
		selection: SubscriptionSelection,
	): Promise<SubscriptionState> {
		return (await this._postNotifications(token, "subscriptions/save", { ...target, ...selection })).json();
	}

	getSubscriberCandidates(
		token: string,
		target: SubscriptionTarget,
		q: string,
		kind?: Subscriber["kind"],
	): Promise<SubscriberCandidate[]> {
		return this._getNotifications(
			token,
			`subscriptions/search?${new URLSearchParams({ ...target, q, ...(kind && { kind }) })}`,
		);
	}

	getPersonalChannels(token: string): Promise<PersonalSubscriptionChannels> {
		return this._getNotifications(token, "subscriptions/channels");
	}
	async setPersonalChannel(token: string, change: SubscriptionChannelChange): Promise<void> {
		await this._postNotifications(token, "subscriptions/channels", change);
	}
	getBroadcastGroups(token: string, resourceId: string, query: string): Promise<BroadcastGroup[]> {
		return this._getNotifications(token, `groups?${new URLSearchParams({ resourceId, q: query })}`);
	}

	getBroadcastUsers(token: string, resourceId: string, query: string): Promise<SubscriberCandidate[]> {
		return this._getNotifications(token, `users?${new URLSearchParams({ resourceId, q: query })}`);
	}

	getBroadcastStatus(token: string, resourceId: string, operationId: string): Promise<BroadcastStatus> {
		return this._getNotifications(token, `broadcasts/status?${new URLSearchParams({ resourceId, operationId })}`);
	}

	async previewBroadcast(token: string, draft: BroadcastDraft): Promise<BroadcastPreview> {
		return this._postBroadcast(token, "broadcasts/preview", draft);
	}
	async sendBroadcast(
		token: string,
		draft: BroadcastDraft &
			Pick<SendBroadcastRequest, "operationId" | "confirmedRecipients" | "publicationSnapshot">,
	): Promise<SendBroadcastResult> {
		return this._postBroadcast(token, "broadcasts", draft, [412]);
	}

	private async _postBroadcast<T>(
		token: string,
		endpoint: string,
		draft: BroadcastDraft,
		handledStatuses: number[] = [],
	): Promise<T> {
		const response = await this._postNotifications(
			token,
			endpoint,
			draft,
			[409, 422, 503, ...handledStatuses],
			120_000,
		);
		if (response.status === 409) {
			const conflict = await response.json().catch(() => null);
			if (conflict?.publicationChanged) return conflict;
			throw new DefaultError(t("notifications.broadcast.error.branch-changed"));
		}
		if (response.status === 503) {
			const body = await response.json().catch(() => null);
			if (body?.error === "broadcast_groups_unavailable") {
				const key = "notifications.broadcast.error.group-provider";
				throw new DefaultError(t(key), httpCause("POST", response), { messageTemplate: { key } });
			}
			throw new GesError("unavailable", { cause: httpCause("POST", response) });
		}
		if (response.status === 422) {
			const { error, unpublished, accessDenied } = await response.json();
			if (accessDenied) return { accessDenied } as T;
			if (error === "group_no_access") throw new DefaultError(t("notifications.broadcast.error.group-access"));
			throw new DefaultError(t("notifications.broadcast.error.unpublished", { titles: unpublished.join(", ") }));
		}
		return response.json();
	}
	getNotificationsSummary(token: string): Promise<NotificationsSummary> {
		return this._getNotifications(token, "summary");
	}

	getNotificationsHistory(
		token: string,
		tab: HistoryTab,
		cursor?: string,
		filters: NotificationsFilters = {},
		id?: string,
	): Promise<NotificationsPage> {
		const params = new URLSearchParams({ tab, limit: String(NOTIFICATIONS_PAGE_SIZE) });
		if (id) params.set("id", id);
		if (cursor) params.set("cursor", cursor);
		if (filters.from) params.set("from", filters.from);
		if (filters.to) params.set("to", filters.to);
		if (filters.actors) params.set("actors", filters.actors.join(","));
		if (filters.catalogs) params.set("catalogs", filters.catalogs.join(","));
		return this._getNotifications(token, `history?${params}`);
	}

	getNotificationFilterOptions(token: string): Promise<NotificationsFilterOptions> {
		return this._getNotifications(token, "filters");
	}

	async markNotificationsRead(token: string, ids: number[], read: boolean): Promise<void> {
		await this._postNotifications(token, "mark-read", { ids, read });
	}

	async markAllNotificationsRead(token: string): Promise<void> {
		await this._postNotifications(token, "mark-all-read", {});
	}

	async readNotificationsByObject(token: string, resourceId: string, path: string): Promise<void> {
		await this._postNotifications(token, "read-by-object", { resourceId, path });
	}

	private async _getNotifications<T>(
		token: string,
		endpoint: string,
		timeoutMs = NOTIFICATIONS_TIMEOUT_MS,
	): Promise<T> {
		const res = await requestGes("GET", () =>
			fetch(`${this._gesUrl}/enterprise/notifications/v2/${endpoint}`, {
				headers: { Authorization: `Bearer ${token}` },
				signal: AbortSignal.timeout(timeoutMs),
			}),
		);
		return (await res.json()) as T;
	}

	private _postNotifications(
		token: string,
		endpoint: string,
		body: object,
		handledStatuses?: readonly number[],
		timeoutMs = NOTIFICATIONS_TIMEOUT_MS,
	): Promise<Response> {
		const signal = AbortSignal.timeout(timeoutMs);
		return requestGes(
			"POST",
			() =>
				fetch(`${this._gesUrl}/enterprise/notifications/v2/${endpoint}`, {
					method: "POST",
					headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
					body: JSON.stringify(body),
					signal,
				}),
			handledStatuses,
		);
	}

	async check() {
		try {
			if (!this._gesUrl.includes("http")) return false;

			const signal = AbortSignal.timeout(10000);

			try {
				const res = await fetch(`${this._gesUrl}/enterprise/health-hwREfnmK`, { signal });
				return res.ok;
			} catch {
				return false;
			}
		} catch {
			return false;
		}
	}

	async healthcheckAiAgent(token: string): Promise<AiAgentHealthcheckVerdict> {
		if (!this._gesUrl || !token) return "unavailable";

		try {
			const baseUrl = this._gesUrl.replace(/\/+$/, "");
			const res = await fetch(`${baseUrl}/ai-agent/healthcheck`, {
				method: "GET",
				headers: { Authorization: `Bearer ${token}` },
				credentials: "include",
			});
			if (AI_AGENT_REFUSED_STATUSES.includes(res.status)) return "unavailable";
			if (res.status === 503) {
				const data = (await res.json().catch(() => null)) as { type?: string } | null;
				return data?.type === "not_enabled" ? "unavailable" : "failed";
			}
			if (!res.ok) return "failed";

			const data = (await res.json()) as { type?: string };
			return data?.type === "ok" ? "available" : "unavailable";
		} catch {
			return "failed";
		}
	}

	async listAiAgentModels(token: string): Promise<AiAgentModelsResponse | null> {
		if (!this._gesUrl || !token) return null;

		try {
			const baseUrl = this._gesUrl.replace(/\/+$/, "");
			const res = await fetch(`${baseUrl}/ai-agent/models`, {
				method: "GET",
				headers: { Authorization: `Bearer ${token}` },
				credentials: "include",
			});
			if (!res.ok) return null;

			return parseAiAgentModelsResponse(await res.json());
		} catch {
			return null;
		}
	}

	async getUser(token: string) {
		if (!this._gesUrl) return;

		let res: Response;
		try {
			const headers = {
				Authorization: `Bearer ${token ? token : "null"}`,
			};
			res = await fetch(`${this._gesUrl}/enterprise/sso/get-user`, {
				headers,
				credentials: "include",
			});
		} catch (e) {
			throw new GesError("offline", { cause: e });
		}

		if (!res.ok || res.status !== 200) {
			throw new GesError(gesErrorCodeByStatus(res.status), { cause: httpCause("GET", res) });
		}

		let data: EnterpriseUserData;
		try {
			data = (await res.json()) as EnterpriseUserData;
		} catch (e) {
			throw new GesError("malformed", { cause: e });
		}

		const catalogsPermissions = data.catalogsPermissions;
		const newCatalogsPermissions: { [catalogName: string]: string[] } = {};
		const newCatalogsProps: {
			[catalogName: string]: { branches?: string[]; mainBranch: string; mainBranchProtected: boolean };
		} = {};
		catalogsPermissions.forEach(({ resourceId, permissions, props }) => {
			const split = resourceId.split("/");
			const catalogName = split.pop();
			if (!catalogName) return;
			newCatalogsPermissions[catalogName] = permissions;
			newCatalogsProps[catalogName] = props;
		});
		return { ...data, catalogsPermissions: newCatalogsPermissions, catalogsProps: newCatalogsProps };
	}

	async checkIsAdmin(token: string): Promise<EnterpriseAuthResult> {
		const headers = {
			Authorization: `Bearer ${token}`,
		};
		const url = `${this._gesUrl}/enterprise/config/check`;
		try {
			const res = await fetch(url, { headers, credentials: "include" });
			if (res.status === 200) return EnterpriseAuthResult.Permitted;
			return gesErrorCodeByStatus(res.status) === "unauthorized"
				? EnterpriseAuthResult.Forbidden
				: EnterpriseAuthResult.Error;
		} catch {
			return EnterpriseAuthResult.Error;
		}
	}

	async saveWorkspaceLayout(
		token: string,
		items: WorkspaceLayoutItem[],
		widgetManifests?: import("@ext/workspace/layout/widgetDocuments").WidgetDocument[],
	): Promise<void> {
		await requestGes("POST", () =>
			fetch(`${this._gesUrl}/enterprise/config/workspace/layout/set`, {
				method: "POST",
				headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
				body: JSON.stringify(widgetManifests ? { items, widgetManifests } : items),
				credentials: "include",
			}),
		);
	}

	widgetResourceUrl(id: string, name: string): string {
		const url = new URL(`${this._gesUrl}/enterprise/config/workspace/layout/get-widget-resource`);
		url.searchParams.set("id", id);
		url.searchParams.set("name", name);
		return url.toString();
	}

	async getWidgetResource(id: string, name: string, signal?: AbortSignal): Promise<Buffer | null> {
		const response = await fetch(this.widgetResourceUrl(id, name), { signal, credentials: "include" });
		if (response.status === 404) return null;
		if (!response.ok) throw new Error(`GES widget resource read failed (${response.status})`);
		return Buffer.from(await response.arrayBuffer());
	}

	async stageWidgetResource(token: string, id: string, name: string, data: Buffer): Promise<string> {
		const url = new URL(`${this._gesUrl}/enterprise/config/workspace/layout/upload-widget-resource`);
		url.searchParams.set("id", id);
		url.searchParams.set("name", name);
		const response = await requestGes("POST", () =>
			fetch(url, {
				method: "POST",
				headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/octet-stream" },
				body: data as unknown as BodyInit,
				credentials: "include",
			}),
		);
		return (await response.json()).token;
	}

	async getUsers(search: string, token: string): Promise<{ name: string; email: string }[]> {
		if (!search?.trim()) return [];
		const res = await fetch(`${this._gesUrl}/sso/connectors/getUsers`, {
			method: "POST",
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
			body: JSON.stringify({ emailOrCn: search }),
			credentials: "include",
		});
		if (!res.ok) {
			logError("enterprise-user-search-failed", undefined, { status: res.status });
			return [];
		}
		return res.json();
	}

	async searchQuizUsers(token: string, query: string): Promise<QuizUser[]> {
		const res = await requestGes("POST", () =>
			fetch(`${this._gesUrl}/sso/connectors/quiz/getUsers`, {
				method: "POST",
				headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
				body: JSON.stringify({ query }),
				credentials: "include",
			}),
		);
		return res.json();
	}

	async isEnabledGetUsers(): Promise<boolean> {
		const res = await fetch(`${this._gesUrl}/sso/connectors/enabled`, { credentials: "include" });
		return res.ok && res.status === 200;
	}

	async getGroups(search: string, token: string): Promise<{ id: string; name: string }[]> {
		const res = await fetch(`${this._gesUrl}/sso/connectors/getGroups`, {
			method: "POST",
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
			body: JSON.stringify({ groupName: search }),
			credentials: "include",
		});
		if (!res.ok) {
			logError("enterprise-group-search-failed", undefined, { status: res.status });
			return [];
		}
		return res.json();
	}

	async isEnabledGetGroups(): Promise<boolean> {
		const res = await fetch(`${this._gesUrl}/sso/connectors/groups/enabled`, { credentials: "include" });
		return res.ok && res.status === 200;
	}

	/**
	 * Mirrors `resolve_enterprise_version` in the tauri updater: a HEAD on
	 * `<gesUrl>/enterprise` answers with the `X-Ges-Version` header.
	 *
	 * Deliberately uncredentialed: GES replies with `Access-Control-Expose-Headers: *`,
	 * and a browser only treats that as a wildcard for requests without credentials —
	 * with `credentials: "include"` the header would be unreadable from the webview.
	 */
	async getVersion(): Promise<string | undefined> {
		if (!this._gesUrl) return;

		try {
			const baseUrl = this._gesUrl.replace(/\/+$/, "");
			const res = await fetch(`${baseUrl}/enterprise`, { method: "HEAD" });
			return res.headers.get("x-ges-version") ?? undefined;
		} catch {
			return;
		}
	}

	async logout(token: string) {
		const url = `${this._gesUrl}/enterprise/sso/logout`;

		let res: Response;
		try {
			res = await fetch(url, {
				headers: { Authorization: `Bearer ${token}` },
				credentials: "include",
			});
		} catch (e) {
			throw this._logoutError(e);
		}

		if (res.ok) return;

		if (res.status === 404 || res.status >= 500) {
			logWarn("enterprise-logout-fallback", undefined, { status: res.status });
			return;
		}

		throw this._logoutError(httpCause("GET", res));
	}

	// `showCause: false` only hides the cause in the dialog; `sendBug` and the logs still get it.
	private _logoutError(cause?: Error) {
		return new DefaultError(
			stripMarkup(t("enterprise.logout.error-message", { url: this._gesUrl })),
			cause,
			{
				errorCode: EnterpriseErrorCode.LogoutFailed,
				showCause: false,
				messageTemplate: {
					key: "enterprise.logout.error-message",
					values: { url: { href: this._gesUrl, text: this._gesUrl } },
				},
			},
			false,
			t("enterprise.logout.error"),
		);
	}

	async checkStyleGuide(paragraphs: CheckChunk[]): Promise<CheckSuggestion[] | ResponseError> {
		try {
			const res = await fetch(`${this._gesUrl}/enterprise/style-guide/check`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ chunks: paragraphs }),
				credentials: "include",
			});
			const status = res.status;
			if (status === 503) return { code: status, message: t("style-guide.disabled") };

			if (!res.ok) return { code: status, message: t("style-guide.failed-to-check") };
			return await res.json();
		} catch (e) {
			logError("enterprise-style-guide-check-failed", e);
			return { code: 500, message: t("style-guide.failed-to-check") };
		}
	}

	async healthcheckStyleGuide() {
		try {
			const res = await fetch(`${this._gesUrl}/enterprise/style-guide/health`, { credentials: "include" });
			return res.ok;
		} catch {
			return false;
		}
	}

	async initStorage(token: string, resourceId: string): Promise<GesResult<boolean>> {
		try {
			const res = await fetch(`${this._gesUrl}/enterprise/config/init-repo`, {
				method: "POST",
				headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
				body: JSON.stringify({ resourceId }),
				credentials: "include",
			});
			if (res.status === 403)
				throw new DefaultError(t("enterprise.init-repo.forbidden"), httpCause("POST", res), {
					titleTemplate: { key: "enterprise.init-repo.forbidden-title", values: {} },
				});
			if (res.status === 409) throw new RepositoryAlreadyExistsError(httpCause("POST", res));

			return res.ok ? { data: true } : { cause: httpCause("POST", res) };
		} catch (e) {
			if (e instanceof DefaultError) throw e;
			throw new DefaultError(t("enterprise.init-repo.error"), e, {
				showCause: true,
				titleTemplate: { key: "enterprise.init-repo.error-title", values: {} },
			});
		}
	}

	async deleteResource(token: string, resourceId: string) {
		try {
			const res = await fetch(`${this._gesUrl}/enterprise/config/resources/delete`, {
				method: "POST",
				headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
				body: JSON.stringify({ resourceIds: [resourceId] }),
				credentials: "include",
			});
			if (res.status === 403) throw new DefaultError(t("enterprise.delete-resource.forbidden"));

			return res.ok;
		} catch (e) {
			if (e instanceof DefaultError) throw e;
			throw new DefaultError(t("enterprise.delete-resource.error"), e, { showCause: true });
		}
	}

	async getToken(oneTimeCode: string): Promise<GesResult<string>> {
		if (!this._gesUrl || !oneTimeCode) return {};

		const res = await fetch(`${this._gesUrl}/enterprise/sso/token`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ oneTimeCode }),
			credentials: "include",
		});
		if (!res.ok || res.status !== 200) return { cause: httpCause("POST", res) };

		return { data: await res.text() };
	}

	async getUserSettings(token: string): Promise<GesResult<UserSettings>> {
		if (!this._gesUrl || !token) return {};

		const res = await fetch(`${this._gesUrl}/enterprise/sso/get-user-settings`, {
			headers: { Authorization: `Bearer ${token}` },
			credentials: "include",
		});
		if (!res.ok || res.status !== 200) return { cause: httpCause("GET", res) };

		return { data: await res.json() };
	}

	/** Throws on any failure: an empty list must mean "nothing to clone", not "request failed". */
	async getAvailableCatalogs(token: string): Promise<AvailableCatalog[]> {
		if (!this._gesUrl || !token) return [];

		const res = await requestGes("GET", () =>
			fetch(`${this._gesUrl}/enterprise/catalogs/available`, {
				headers: { Authorization: `Bearer ${token}` },
				credentials: "include",
				signal: AbortSignal.timeout(AVAILABLE_CATALOGS_TIMEOUT_MS),
			}),
		);

		const data: { updatedAt: string; catalogs: AvailableCatalog[] } = await res.json();
		return data.catalogs ?? [];
	}

	async checkCatalogTitle(token: string, body: CatalogTitleCheckRequest): Promise<CatalogTitleCheckResult> {
		const res = await requestGes(
			"POST",
			() =>
				fetch(`${this._gesUrl}/enterprise/catalogs/check-title`, {
					method: "POST",
					headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
					body: JSON.stringify(body),
					credentials: "include",
					signal: AbortSignal.timeout(AVAILABLE_CATALOGS_TIMEOUT_MS),
				}),
			[404],
		);
		if (res.status === 404) return { supported: false };
		const data: unknown = await res.json().catch((cause) => {
			throw new GesError("malformed", { cause });
		});
		if (!data || typeof data !== "object" || typeof (data as { taken?: unknown }).taken !== "boolean")
			throw new GesError("malformed");
		return { taken: (data as { taken: boolean }).taken };
	}

	async getCatalogRepositoryName(
		token: string,
		body: CatalogRepositoryNameRequest,
	): Promise<CatalogRepositoryNameResponse | { supported: false }> {
		const res = await requestGes(
			"POST",
			() =>
				fetch(`${this._gesUrl}/enterprise/catalogs/repository-name`, {
					method: "POST",
					headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
					body: JSON.stringify(body),
					credentials: "include",
				}),
			[404],
		);
		if (res.status === 404) return { supported: false };
		return res.json();
	}

	async getCatalogLogo(token: string, repo: string, theme: Theme): Promise<Blob | null> {
		if (!this._gesUrl || !token) return null;

		try {
			const res = await fetch(
				`${this._gesUrl}/enterprise/catalogs/logo?repo=${encodeURIComponent(repo)}&theme=${theme}`,
				{
					headers: { Authorization: `Bearer ${token}` },
					credentials: "include",
					signal: AbortSignal.timeout(10000),
				},
			);
			if (!res.ok || res.status !== 200) {
				logWarn("enterprise-catalog-logo-failed", undefined, { repo, status: res.status });
				return null;
			}

			return await res.blob();
		} catch (e) {
			logError("enterprise-catalog-logo-failed", e, { repo });
			return null;
		}
	}

	async addReviews(
		token: string,
		resourceId: string,
		reviewers: string[],
		branch: string,
	): Promise<GesResult<boolean>> {
		if (!this._gesUrl || !token) return {};

		const res = await fetch(`${this._gesUrl}/enterprise/config/add-reviews`, {
			method: "POST",
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
			body: JSON.stringify({ resourceId, reviewers, branch }),
			credentials: "include",
		});

		if (res.status === 403)
			throw new DefaultError(t("enterprise.add-reviews.forbidden"), httpCause("POST", res), {
				titleTemplate: { key: "enterprise.add-reviews.forbidden-title", values: {} },
			});
		if (res.status === 400)
			throw new DefaultError(t("enterprise.add-reviews.not-found"), httpCause("POST", res), {
				titleTemplate: { key: "enterprise.add-reviews.not-found-title", values: {} },
			});

		return res.ok && res.status === 200 ? { data: true } : { cause: httpCause("POST", res) };
	}

	async getClientWorkspace(configHash?: string, withSynonyms = false): Promise<EnterpriseWorkspaceConfig> {
		if (!this._gesUrl) return;

		try {
			const url = new URL(`${this._gesUrl}/enterprise/config/get-workspace-config`);
			if (configHash) url.searchParams.append("hash", configHash);
			url.searchParams.set("widgetResources", "1");
			// Tells GES the client uses the dictionary of search synonyms, which older clients do not know.
			if (withSynonyms) url.searchParams.append("synonyms", "1");

			const res = await fetch(url.toString(), { credentials: "include" });

			if (!res.ok || res.status !== 200) return;

			return await res.json();
		} catch (e) {
			logError("enterprise-workspace-config-failed", e);
			return;
		}
	}

	async mailSendOTP(email: string): Promise<{ status: number; timeLeft?: number }> {
		const res = await fetch(`${this._gesUrl}/enterprise/mail/send-otp`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email }),
			credentials: "include",
		});

		if (res.status === 429) return { status: res.status, timeLeft: (await res.json())?.timeLeft };

		return { status: res.status };
	}

	async mailLoginOTP(email: string, otp: string) {
		const res = await fetch(`${this._gesUrl}/enterprise/mail/login-otp`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email, otp }),
			credentials: "include",
		});

		if (!res.ok) return;

		return await res.json();
	}

	private async _requestQuiz(
		path: string,
		token: string,
		body?: unknown,
		handledStatuses: number[] = [],
	): Promise<Response> {
		const method = body === undefined ? "GET" : "POST";
		const url = `${this._gesUrl}/enterprise/modules/quiz/${path}`;
		const request: RequestInit = {
			method,
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
			...(body !== undefined && { body: JSON.stringify(body) }),
		};
		let res: Response;
		try {
			res = await requestGes(method, () => fetch(url, request), [...handledStatuses, 400, 409]);
		} catch (error) {
			if (!(error instanceof GesError)) throw error;
			const code =
				error.code === "offline" ? "offline" : error.code === "unauthorized" ? "unauthorized" : "unavailable";
			throw new QuizRequestError(code, error);
		}
		if (res.ok || handledStatuses.includes(res.status)) return res;
		const payload = this._tryParseJsonText(await res.text());

		for (const code of quizServerErrorCodes) {
			if (payload && typeof payload === "object" && "code" in payload && payload.code === code)
				throw new QuizRequestError(code, httpCause(method, res));
		}
		throw new QuizRequestError("invalid", httpCause(method, res));
	}

	private _tryParseJsonText(text: string): unknown {
		if (!text.trim()) return null;
		try {
			return JSON.parse(text);
		} catch (error) {
			if (!(error instanceof SyntaxError)) throw error;
			return null;
		}
	}

	private _parseJsonText(text: string): unknown {
		try {
			return JSON.parse(text);
		} catch (error) {
			if (!(error instanceof SyntaxError)) throw error;
			throw new QuizRequestError("malformed", error);
		}
	}

	private async _readQuizJson(res: Response): Promise<unknown> {
		return this._parseJsonText(await res.text());
	}

	private async _parseQuiz<T>(res: Response, schema: z.ZodType<T>): Promise<T> {
		const parsed = schema.safeParse(await this._readQuizJson(res));
		if (!parsed.success) throw new QuizRequestError("malformed", parsed.error);
		return parsed.data;
	}

	async existsQuizTest(token: string, testId: number): Promise<boolean> {
		return this._parseQuiz(
			await this._requestQuiz(`test/exist?id=${encodeURIComponent(testId)}`, token),
			z.boolean(),
		);
	}

	async addQuizTest(token: string, test: QuizTestCreate): Promise<boolean> {
		return this._parseQuiz(await this._requestQuiz("test/add", token, test), z.literal(true));
	}

	async addQuizAnswer(token: string, answer: QuizAnswerCreate): Promise<QuizAnswerSaveStatus> {
		const res = await this._requestQuiz("answer/add", token, answer, [409]);
		if (res.status === 409) {
			const text = (await res.text()).trim();
			if (!text || text === "Conflict") return "exists";
			const body = this._parseJsonText(text);
			if (body && typeof body === "object" && "code" in body) {
				const code = quizServerErrorCodes.find((item) => item === body.code);
				if (code) throw new QuizRequestError(code);
				throw new QuizRequestError("invalid");
			}
			return "exists";
		}
		const parsed = await this._parseQuiz(res, z.union([z.literal(true), quizSubmissionSchema]));
		return parsed === true ? "saved" : parsed;
	}

	async startQuizAttempt(token: string, testId: number): Promise<QuizAttemptState> {
		const res = await this._requestQuiz("attempt/start", token, { testId }, [404]);
		if (res.status === 404) throw new QuizRequestError("unsupported");
		return this._parseQuiz(res, quizAttemptSchema);
	}

	async saveQuizAttempt(token: string, attemptId: number, answers: CheckAnswer[]): Promise<QuizAttemptState> {
		return this._parseQuiz(
			await this._requestQuiz("attempt/save", token, { attemptId, answers }),
			quizAttemptSchema,
		);
	}

	/** `null` from a server that does not schedule: no route (no database) or no answer. */
	async getSchedule(
		token: string,
		resourceId: string,
		sourceBranch: string,
		head?: string,
	): Promise<ScheduleView | null> {
		const query = new URLSearchParams({ resourceId, sourceBranch, ...(head ? { head } : {}) });
		try {
			const res = await fetch(`${this._gesUrl}/enterprise/schedule/get?${query}`, {
				headers: { Authorization: `Bearer ${token}` },
			});
			return res.ok ? await res.json() : null;
		} catch {
			return null;
		}
	}

	/** A refusal comes back as its code: the panel shows its own text for each. */
	async setSchedule(
		token: string,
		body: { resourceId: string; sourceBranch: string; runAt: string; message: string | null },
	): Promise<{ schedule?: ScheduleDto; error?: string }> {
		return this._sendSchedule(token, "set", body);
	}

	async cancelSchedule(
		token: string,
		body: { resourceId: string; sourceBranch: string },
	): Promise<{ error?: string }> {
		return this._sendSchedule(token, "cancel", body);
	}

	private async _sendSchedule<T>(token: string, action: string, body: object): Promise<T & { error?: string }> {
		try {
			const res = await fetch(`${this._gesUrl}/enterprise/schedule/${action}`, {
				method: "POST",
				headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
				body: JSON.stringify(body),
			});
			if (res.status === 204) return {} as T;
			// No route: a server without a database, which schedules nothing.
			if (res.status === 404) return { error: "no-route" } as T & { error: string };
			const json = await res.json().catch(() => ({}));
			return res.ok ? json : { ...json, error: json.error ?? "unavailable" };
		} catch {
			return { error: "unavailable" } as T & { error: string };
		}
	}

	async healthcheckAccessTokens(token: string): Promise<boolean> {
		try {
			const res = await fetch(`${this._gesUrl}/enterprise/config/access-tokens/health`, {
				headers: { Authorization: `Bearer ${token}` },
			});
			return res.status === 204;
		} catch {
			return false;
		}
	}

	async checkShareNotificationsEnabled(token: string): Promise<boolean | null> {
		try {
			const res = await requestGes(
				"GET",
				() =>
					fetch(`${this._gesUrl}/enterprise/share/notifications/enabled`, {
						headers: { Authorization: `Bearer ${token}` },
					}),
				[204, 503, 403],
			);
			if (res.status === 204) return true;
			if (res.status === 503 || res.status === 403) return false;
			return null;
		} catch {
			return null;
		}
	}

	async getAccessTokens(token: string): Promise<AccessTokenItem[]> {
		const res = await requestGes("GET", () =>
			fetch(`${this._gesUrl}/enterprise/config/access-tokens/get`, {
				headers: { Authorization: `Bearer ${token}` },
				credentials: "include",
			}),
		);

		const data: { tokens: AccessTokenItem[] } = await res.json();
		return data.tokens;
	}

	async createAccessToken(token: string, payload: { name: string; expiresAt: string }): Promise<string> {
		const res = await requestGes("POST", () =>
			fetch(`${this._gesUrl}/enterprise/config/access-tokens/create`, {
				method: "POST",
				headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
				body: JSON.stringify(payload),
				credentials: "include",
			}),
		);

		const data: { token: string } = await res.json();
		return data.token;
	}

	async revokeAccessToken(token: string, id: string): Promise<void> {
		await requestGes("POST", () =>
			fetch(`${this._gesUrl}/enterprise/config/access-tokens/revoke`, {
				method: "POST",
				headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
				body: JSON.stringify({ id: String(id) }),
				credentials: "include",
			}),
		);
	}

	async getLatestQuizAnswer(
		token: string,
		articleId: number,
		questions: QuizTestCreate["questions"],
		userMail: string,
		settings?: StoredQuizSettings,
	): Promise<QuizLatestState> {
		const res = await this._requestQuiz(
			"answer/latest",
			token,
			{ articleId, questions, userMail, settings },
			[404],
		);
		const unsupported: QuizLatestState = {
			supportsAttempts: false,
			data: null,
			result: null,
			attempt: null,
			attemptsLeft: null,
		};
		if (res.status === 404) return unsupported;
		const body = await this._readQuizJson(res);
		if (body && typeof body === "object" && Object.hasOwn(body, "attemptsLeft")) {
			const parsed = quizLatestSchema.safeParse(body);
			if (!parsed.success) throw new QuizRequestError("malformed", parsed.error);
			return { ...parsed.data, supportsAttempts: true };
		}
		const old = z.object({ data: quizAnswersSchema.nullable() }).safeParse(body);
		if (!old.success) throw new QuizRequestError("malformed", old.error);
		return { ...unsupported, data: old.data.data };
	}

	async getQuizTestByUser(
		token: string,
		testId: number,
		userMail: string,
	): Promise<QuizAnswerCreate["answers"] | null> {
		const res = await this._requestQuiz(
			`answer/get-by-user?test_id=${encodeURIComponent(testId)}&user_mail=${encodeURIComponent(userMail)}`,
			token,
		);
		return (await this._parseQuiz(res, z.object({ data: quizAnswersSchema.nullable() }))).data;
	}
}

export default EnterpriseApi;
