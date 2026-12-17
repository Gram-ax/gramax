/** biome-ignore-all lint/suspicious/noDocumentCookie: <portal SSR support> */

import { withRetries } from "@core/utils/withRetries";
import type { EditorsSettings } from "@ext/enterprise/components/admin/settings/editors/types/EditorsComponentTypes";
import type { ErrorCheckSettings } from "@ext/enterprise/components/admin/settings/errorCheck/ErrorCheckComponent";
import type { FeedbackSettings } from "@ext/enterprise/components/admin/settings/feedback/FeedbackComponent";
import { reportParams } from "@ext/enterprise/components/admin/settings/feedback/reportParams";
import type {
	CommentsReportItem,
	CommentThread,
	FeedbackKind,
	ProcessedChange,
	RatingsReportItem,
	ReportExportParams,
	ReportOptionsList,
	ReportOptionsPage,
	ReportOptionsQuery,
	ReportPage,
	ReportQuery,
} from "@ext/enterprise/components/admin/settings/feedback/reportTypes";
import type { GuestsSettings } from "@ext/enterprise/components/admin/settings/guests/types/GuestsComponent";
import type { AccessSave } from "@ext/enterprise/components/admin/settings/members/model/AccessSave";
import type { AnonymousFilter } from "@ext/enterprise/components/admin/settings/metrics/filters";
import type { ArticleRatingsResponse } from "@ext/enterprise/components/admin/settings/metrics/search/ratings/ArticleRatingsTableConfig";
import type { SearchTableDataResponse } from "@ext/enterprise/components/admin/settings/metrics/search/table/SearchMetricsTableConfig";
import type {
	ChartDataPoint,
	MetricsCatalogsResponse,
	MetricsConfigSettings,
	MetricsUsersResponse,
	SearchChartDataPoint,
	SearchMetricsCatalogsResponse,
	SearchQueryDetailsResponse,
	TableDataResponse,
} from "@ext/enterprise/components/admin/settings/metrics/types";
import type { QuizTableFilters } from "@ext/enterprise/components/admin/settings/quiz/components/QuizTableControls";
import { normalizeQuizAttemptData } from "@ext/enterprise/components/admin/settings/quiz/logic/normalizeQuizTestData";
import type { QuizSettings } from "@ext/enterprise/components/admin/settings/quiz/QuizComponent";
import type {
	QuizAttemptData,
	QuizFormAnswers,
	QuizFormSummary,
	QuizTest,
	SearchedAnsweredUsers,
	SearchedAnsweredUsersResponse,
} from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import type { SearchSettings } from "@ext/enterprise/components/admin/settings/search/types/SearchComponent";
import type { StyleGuideSettings } from "@ext/enterprise/components/admin/settings/styleGuide/StyleGuideComponent";
import type {
	GitGroup,
	WorkspaceSettings,
} from "@ext/enterprise/components/admin/settings/workspace/types/WorkspaceComponent";
import type {
	RequestCursor,
	RequestData,
} from "@ext/enterprise/components/admin/ui-kit/table/LazyInfinityTable/LazyInfinityTable";
import { GesError, gesErrorCodeByResponse, gesErrorCodeByStatus } from "@ext/enterprise/errors/GesError";
import type { ProcessedFields } from "@ext/enterprise/feedback/types";
import type { MailSettings } from "@ext/enterprise/logic/mailSettings";
import type { ScheduledPublishSettings, Settings } from "@ext/enterprise/types/EnterpriseAdmin";
import t from "@ext/localization/locale/translate";
import { addEvent, Level, logError, trace } from "@ext/loggers/opentelemetry";
import type { CheckChunk, CheckOverrideSettings, CheckSuggestion } from "@ics/gx-vector-search";
import type { PluginsSettings } from "./types/PluginsSettings";

export interface searchUserInfo {
	email: string;
	name: string;
}

export interface searchGroupInfo {
	id: string;
	name: string;
}

export interface NotificationItemFromAPI {
	id: number;
	article_title: string;
	article_url: string;
	catalog_name: string;
	preview_text?: string;
	created_at: string;
	is_read: boolean;
	user_email: string;
	read_at?: string;
	delivered_at?: string;
}

export interface NotificationHistoryResponse {
	items: NotificationItemFromAPI[];
	hasMore: boolean;
	cursor: { created_at: string; id: number } | null;
}

export interface EtagResult<T> {
	data: T | null;
	etag: string | null;
	notModified: boolean;
}

export interface LicenseInfo {
	isValid: boolean;
	editorCount?: number;
	expirationDate?: string;
	unlimitedEditors?: boolean;
	occupiedEditors: number;
}

export interface ViewHistoryExportParams {
	format: "csv" | "xlsx";
	startDate: string;
	endDate: string;
	userEmails: string[];
	catalogs: string[];
	anonymousFilter: AnonymousFilter;
	locale: "en" | "ru";
}

export interface SearchStatisticsExportParams {
	format: "csv" | "xlsx";
	startDate: string;
	endDate: string;
	catalogs: string[];
	userEmails?: string[];
	locale: "en" | "ru";
}

export interface QuizResultsExportParams {
	format: "csv" | "xlsx";
	filters: QuizTableFilters;
	locale: "en" | "ru";
}

const endOfDay = (date: Date): Date => {
	const end = new Date(date);
	end.setHours(23, 59, 59, 999);
	return end;
};

const quizRangeBody = (filters: QuizTableFilters) => ({
	articleId: filters.articleId,
	hash: filters.hash,
	from: filters.from?.toISOString(),
	to: filters.to ? endOfDay(filters.to).toISOString() : undefined,
});

type ConfigTabMap = Omit<Settings, "searchMetrics">;

const specialConfigNameMap: Partial<Record<keyof ConfigTabMap, string>> = {
	styleGuide: "style-guide",
	errorCheck: "error-check",
	metrics: "metrics-config",
	scheduledPublish: "scheduled-publish",
};

const REQUEST_RETRY_COUNT = 3;
const REQUEST_RETRY_DELAY_MS = 1000;
const MAIL_CONFIG_REQUEST_TIMEOUT_MS = 10_000;

type RetryPolicy = { serverErrors: boolean; maxAttempts?: number; body?: () => string };

const isRetryableStatus = (status: number, retry: RetryPolicy): boolean =>
	status === 408 || status === 429 || (retry.serverErrors && status >= 500);

const REQUEST_RETRY: RetryPolicy = { serverErrors: true };

// GES may have applied a save that answers 5xx (a proxy timed out on it), or refuses it for an outage a retry meets too.
const SAVE_RETRY: RetryPolicy = { serverErrors: false };
const MAIL_SAVE_RETRY: RetryPolicy = { serverErrors: false, maxAttempts: 1 };

/** Where GES finds users: a user directory, its own registry of SSO sign-ins, or nowhere. */
export type UsersConnector = "none" | "directory" | "registry";

export type ConfigStorageStatus = { available: boolean; unavailableSince: string | null };

export type ShareNotification = {
	eventId: string;
	retry?: boolean;
};

type MetricsChartFilter = [
	startDate: string,
	endDate: string,
	articleIds?: number[],
	userEmails?: string[],
	anonymousFilter?: AnonymousFilter,
	catalogFilter?: string[],
];

const getMetricsChartParams = (
	...[startDate, endDate, articleIds, userEmails, anonymousFilter, catalogFilter]: MetricsChartFilter
) => {
	const params = new URLSearchParams({ startDate, endDate });
	if (articleIds?.length) params.append("articleIds", articleIds.join(","));
	if (userEmails?.length) params.append("userEmails", userEmails.join(","));
	if (anonymousFilter) params.append("anonymousFilter", anonymousFilter);
	if (catalogFilter?.length) params.append("catalogFilter", catalogFilter.join(","));
	return params.toString();
};

class EnterpriseService {
	constructor(private _url: string) {}

	getGesUrl(): string {
		return this._url;
	}

	private _clearUserCookie(): void {
		document.cookie = "userInfo=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
		document.cookie = "user=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
	}

	private _checkUnauthorized(response: Response): void {
		if (response.status === 401 || response.status === 403) {
			this._clearUserCookie();
		}
	}

	async isAdmin(token: string): Promise<boolean> {
		const res = await fetch(`${this._url}/enterprise/config/check`, {
			headers: { Authorization: `Bearer ${token}` },
			credentials: "include",
		});
		this._checkUnauthorized(res);
		return res.status !== 401 && res.status !== 403;
	}

	async getConfigStorageStatus(token: string): Promise<ConfigStorageStatus> {
		return this._fetchGet<ConfigStorageStatus>("/enterprise/config/storage-status", token);
	}

	async getSystemStatus(token: string, signal?: AbortSignal): Promise<import("./types/SystemStatus").SystemStatus> {
		return this._fetchGet("/enterprise/config/system-status/get", token, signal);
	}

	async getLicenseInfo(token: string): Promise<LicenseInfo> {
		return this._fetchGet<LicenseInfo>("/enterprise/config/license/get", token);
	}

	async checkDataProviderHealth(): Promise<boolean> {
		try {
			const res = await fetch(`${this._url}/enterprise/data-provider-health`);
			if (!res.ok) return false;
			return res.status === 200;
		} catch (error) {
			logError("enterprise-data-provider-health-failed", error);
			return false;
		}
	}

	async checkStyleGuideHealth(): Promise<boolean> {
		try {
			const res = await fetch(`${this._url}/enterprise/style-guide/health`);
			if (!res.ok) return false;
			return res.status === 200;
		} catch (error) {
			logError("enterprise-style-guide-health-failed", error);
			return false;
		}
	}

	// `token` is a bare parameter — the encoder sees a positional array and has no key name to mask by
	@trace({ level: Level.Commands, omitArgs: true })
	async markNotificationsAsRead(userEmail: string, notificationIds: number[], token: string): Promise<boolean> {
		try {
			const res = await fetch(`${this._url}/enterprise/notifications/mark-read`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${token}`,
				},
				credentials: "include",
				body: JSON.stringify({
					email: userEmail,
					notificationIds,
				}),
			});

			this._checkUnauthorized(res);
			return res.ok;
		} catch (error) {
			addEvent("error", Level.Commands, { error: String(error) });
			return false;
		}
	}

	// `token` is a bare parameter — the encoder sees a positional array and has no key name to mask by
	@trace({ level: Level.Internal, omitArgs: true })
	async fetchNotificationHistory(
		userEmail: string,
		token: string,
		opts?: { cursor?: { created_at: string; id: number }; limit?: number },
	): Promise<NotificationHistoryResponse | null> {
		try {
			let url = `${this._url}/enterprise/notifications/history?email=${encodeURIComponent(userEmail)}&unreadOnly=false&limit=${opts?.limit ?? 10}`;
			if (opts?.cursor) {
				url += `&cursor=${encodeURIComponent(JSON.stringify(opts.cursor))}`;
			}

			const res = await fetch(url, {
				method: "GET",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${token}`,
				},
				credentials: "include",
			});

			this._checkUnauthorized(res);
			if (!res.ok) return null;

			return (await res.json()) as NotificationHistoryResponse;
		} catch (error) {
			addEvent("error", Level.Commands, { error: String(error) });
			return null;
		}
	}

	async getMetricsChartData(token: string, ...filter: MetricsChartFilter): Promise<ChartDataPoint[]> {
		const params = getMetricsChartParams(...filter);
		return this._fetchGet<ChartDataPoint[]>(`/enterprise/modules/metrics/getChartData?${params}`, token);
	}

	async getMetricsVisitorsCount(token: string, ...filter: MetricsChartFilter): Promise<number> {
		const params = getMetricsChartParams(...filter);
		const { visitors } = await this._fetchGet<{ visitors: number }>(
			`/enterprise/modules/metrics/getVisitorsCount?${params}`,
			token,
		);
		return visitors;
	}

	async getSearchMetricsTableData(
		token: string,
		startDate: string,
		endDate: string,
		cursor?: string,
		sortBy?: string,
		sortOrder?: string,
		limit?: number,
		catalogFilter?: string[],
		userEmails?: string[],
	): Promise<SearchTableDataResponse> {
		const params = new URLSearchParams({ startDate, endDate });
		if (cursor) params.append("cursor", cursor);
		if (sortBy) params.append("sortBy", sortBy);
		if (sortOrder) params.append("sortOrder", sortOrder);
		if (limit) params.append("limit", limit.toString());
		if (catalogFilter?.length) params.append("catalogFilter", catalogFilter.join(","));
		if (userEmails?.length) params.append("userFilter", userEmails.join(","));
		return this._fetchGet<SearchTableDataResponse>(
			`/enterprise/modules/metrics/getSearchTableData?${params.toString()}`,
			token,
		);
	}

	async getSearchQueryDetails(
		token: string,
		query: string,
		startDate: string,
		endDate: string,
		cursor?: number,
		sortBy?: string,
		sortOrder?: string,
		limit?: number,
		userEmails?: string[],
	): Promise<SearchQueryDetailsResponse> {
		const params = new URLSearchParams({ query, startDate, endDate });
		if (cursor) params.append("cursor", String(cursor));
		if (sortBy) params.append("sortBy", sortBy);
		if (sortOrder) params.append("sortOrder", sortOrder);
		if (limit) params.append("limit", limit.toString());
		if (userEmails?.length) params.append("userFilter", userEmails.join(","));
		return this._fetchGet<SearchQueryDetailsResponse>(
			`/enterprise/modules/metrics/getSearchQueryDetails?${params.toString()}`,
			token,
		);
	}

	async getArticleRatings(
		token: string,
		startDate: string,
		endDate: string,
		cursor?: string,
		sortBy?: string,
		sortOrder?: string,
		limit?: number,
		catalogFilter?: string[],
		userEmails?: string[],
	): Promise<ArticleRatingsResponse> {
		const params = new URLSearchParams({ startDate, endDate });
		if (cursor) params.append("cursor", cursor);
		if (sortBy) params.append("sortBy", sortBy);
		if (sortOrder) params.append("sortOrder", sortOrder);
		if (limit) params.append("limit", limit.toString());
		if (catalogFilter?.length) params.append("catalogFilter", catalogFilter.join(","));
		if (userEmails?.length) params.append("userFilter", userEmails.join(","));
		return this._fetchGet<ArticleRatingsResponse>(
			`/enterprise/modules/metrics/getArticleRatings?${params.toString()}`,
			token,
		);
	}

	async getSearchMetricsChartData(
		token: string,
		startDate: string,
		endDate: string,
		catalogFilter?: string[],
		userEmails?: string[],
	): Promise<SearchChartDataPoint[]> {
		const params = new URLSearchParams({ startDate, endDate });
		if (catalogFilter?.length) params.append("catalogFilter", catalogFilter.join(","));
		if (userEmails?.length) params.append("userFilter", userEmails.join(","));
		return this._fetchGet<SearchChartDataPoint[]>(
			`/enterprise/modules/metrics/getSearchChartData?${params.toString()}`,
			token,
		);
	}

	async getMetricsTableData(
		token: string,
		startDate: string,
		endDate: string,
		limit: number,
		cursor?: number,
		sortBy?: string,
		sortOrder?: string,
		userEmails?: string[],
		anonymousFilter?: AnonymousFilter,
		catalogFilter?: string[],
	): Promise<TableDataResponse> {
		const params = new URLSearchParams({ startDate, endDate, limit: String(limit) });
		if (cursor !== undefined) params.set("cursor", String(cursor));
		if (sortBy) params.set("sortBy", sortBy);
		if (sortOrder) params.set("sortOrder", sortOrder);
		if (userEmails?.length) params.set("userEmails", userEmails.join(","));
		if (anonymousFilter) params.set("anonymousFilter", anonymousFilter);
		if (catalogFilter?.length) params.set("catalogFilter", catalogFilter.join(","));
		return this._fetchGet<TableDataResponse>(
			`/enterprise/modules/metrics/getTableData?${params.toString()}`,
			token,
		);
	}

	exportViewHistory(token: string, params: ViewHistoryExportParams, signal?: AbortSignal): Promise<Blob> {
		return this._exportFile(
			"metrics/exportViewHistory",
			token,
			{
				format: params.format,
				startDate: params.startDate,
				endDate: params.endDate,
				userEmail: params.userEmails,
				catalog: params.catalogs,
				anonymousFilter: params.anonymousFilter,
				locale: params.locale,
			},
			signal,
		);
	}

	exportSearchStatistics(token: string, params: SearchStatisticsExportParams, signal?: AbortSignal): Promise<Blob> {
		return this._exportFile(
			"metrics/exportSearchStatistics",
			token,
			{
				format: params.format,
				startDate: params.startDate,
				endDate: params.endDate,
				catalog: params.catalogs,
				userEmail: params.userEmails,
				locale: params.locale,
			},
			signal,
		);
	}

	exportQuizResults(token: string, params: QuizResultsExportParams, signal?: AbortSignal): Promise<Blob> {
		return this._exportFile(
			"quiz/answer/export",
			token,
			{
				format: params.format,
				users: params.filters.users,
				tests: params.filters.tests,
				result: params.filters.result,
				...quizRangeBody(params.filters),
				locale: params.locale,
			},
			signal,
		);
	}

	private async _exportFile(
		endpoint:
			| "metrics/exportViewHistory"
			| "metrics/exportSearchStatistics"
			| "quiz/answer/export"
			| `feedback/reports/${FeedbackKind}/export`,
		token: string,
		body: Record<string, unknown>,
		signal?: AbortSignal,
	): Promise<Blob> {
		if (!this._url) throw new GesError("not-configured");
		const response = await this._request(`${this._url}/enterprise/modules/${endpoint}`, {
			signal,
			method: "POST",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			credentials: "include",
			body: JSON.stringify(body),
		});
		this._checkUnauthorized(response);
		if (!response.ok) throw new GesError(gesErrorCodeByStatus(response.status));
		return response.blob();
	}

	async getMetricsUsers(
		token: string,
		search?: string,
		limit?: number,
		cursor?: number,
	): Promise<MetricsUsersResponse> {
		const params = new URLSearchParams();
		if (search) params.append("search", search);
		if (limit !== undefined) params.append("limit", limit.toString());
		if (cursor !== undefined) params.append("cursor", cursor.toString());
		return this._fetchGet<MetricsUsersResponse>(
			`/enterprise/modules/metrics/getMetricsUsers?${params.toString()}`,
			token,
		);
	}

	async getMetricsCatalogs(
		token: string,
		search?: string,
		limit?: number,
		cursor?: number,
	): Promise<MetricsCatalogsResponse> {
		const params = new URLSearchParams();
		if (search) params.append("search", search);
		if (limit !== undefined) params.append("limit", limit.toString());
		if (cursor !== undefined) params.append("cursor", cursor.toString());
		return this._fetchGet<MetricsCatalogsResponse>(
			`/enterprise/modules/metrics/getMetricsCatalogs?${params.toString()}`,
			token,
		);
	}

	async getSearchMetricsCatalogs(
		token: string,
		search?: string,
		limit?: number,
		cursor?: number,
		names?: string[],
	): Promise<SearchMetricsCatalogsResponse> {
		const params = new URLSearchParams();
		if (search) params.append("search", search);
		if (limit !== undefined) params.append("limit", limit.toString());
		if (cursor !== undefined) params.append("cursor", cursor.toString());
		if (names?.length) params.append("names", names.join(","));
		return this._fetchGet<SearchMetricsCatalogsResponse>(
			`/enterprise/modules/metrics/getSearchMetricsCatalogs?${params.toString()}`,
			token,
		);
	}

	getResources(token: string, page: number): Promise<{ repos: string[]; total: number }> {
		return this._fetchGet<{ repos: string[]; total: number }>(`/enterprise/git/get-repos?page=${page}`, token);
	}

	getBranches(token: string, repoName: string, search: string, signal?: AbortSignal): Promise<string[]> {
		const params = new URLSearchParams({ repoName, search });
		return this._fetchGet<string[]>(`/enterprise/git/get-branches?${params}`, token, signal);
	}

	async getGitGroups(token: string, search: string, signal?: AbortSignal): Promise<GitGroup[]> {
		const params = new URLSearchParams({ search });
		const { groups } = await this._fetchGet<{ groups: GitGroup[] }>(
			`/enterprise/git/get-groups?${params}`,
			token,
			signal,
		);
		return groups;
	}

	async getGitGroup(token: string, id: number, signal?: AbortSignal): Promise<GitGroup | null> {
		const { group } = await this._fetchGet<{ group: GitGroup | null }>(
			`/enterprise/git/get-group?${new URLSearchParams({ id: String(id) })}`,
			token,
			signal,
		);
		return group;
	}

	setWorkspace(token: string, workspace: WorkspaceSettings) {
		return this._postConfig("workspace/set", token, workspace);
	}

	setEditors(token: string, editors: EditorsSettings) {
		return this._postConfig("editors/set", token, editors);
	}

	async saveAccess(token: string, save: AccessSave & { shareNotification?: ShareNotification }) {
		const upserts = save.resources.upserts.map(
			({ id, mainBranch, mainBranchProtected, accessRevision, access }) => ({
				id,
				mainBranch,
				mainBranchProtected,
				accessRevision,
				access,
			}),
		);
		const body = { ...save, resources: { ...save.resources, upserts } };
		const replay = save.shareNotification && {
			...body,
			shareNotification: { ...save.shareNotification, retry: true },
		};
		const response = await this._postConfigResponse(
			"access/set",
			token,
			body,
			replay ? { ...SAVE_RETRY, body: () => JSON.stringify(replay) } : SAVE_RETRY,
		);
		if (save.shareNotification && response.headers.get("Content-Type")?.includes("application/json")) {
			return this._parseJson<{ shareNotification?: "failed" | "partial" | "empty" }>(response);
		}
	}

	async setMail(token: string, mail: MailSettings): Promise<void> {
		try {
			await this._withMailConfigDeadline((signal) =>
				this._postConfig("mail/set", token, mail, signal, MAIL_SAVE_RETRY),
			);
		} catch (error) {
			if (
				(error instanceof DOMException && error.name === "TimeoutError") ||
				(error instanceof GesError && ["offline", "unavailable", "malformed"].includes(error.code))
			)
				throw new GesError("save-outcome-unknown", { cause: error });
			throw error;
		}
	}

	setGuests(token: string, guests: GuestsSettings) {
		return this._postConfig("guests/set", token, guests);
	}

	setErrorCheck(token: string, errorCheck: ErrorCheckSettings) {
		return this._postConfig("error-check/set", token, errorCheck);
	}

	setSearch(token: string, search: SearchSettings) {
		return this._postConfig("search/set", token, search);
	}

	setStyleGuide(token: string, styleGuide: StyleGuideSettings) {
		return this._postConfig("style-guide/set", token, styleGuide);
	}

	async checkStyleGuide(
		chunks: CheckChunk[],
		providers: ["languageTool" | "llm"],
		overrideSettings?: CheckOverrideSettings,
		checkSpelling?: boolean,
		signal?: AbortSignal,
	): Promise<CheckSuggestion[]> {
		try {
			const res = await fetch(`${this._url}/enterprise/style-guide/check`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					chunks,
					providers: providers,
					overrideSettings,
					checkSpelling,
				}),
				credentials: "include",
				signal,
			});

			if (res.status === 503) throw new Error(t("enterprise.admin.check.service-unavailable"));
			if (!res.ok) throw new Error(t("enterprise.admin.check.check-failed"));

			const response = await res.json();
			return response;
		} catch (e) {
			logError("enterprise-check-failed", e);
			throw e;
		}
	}

	setQuizConfig(token: string, quiz: QuizSettings) {
		return this._postConfig("quiz/set", token, quiz);
	}

	setFeedbackConfig(token: string, feedback: FeedbackSettings) {
		return this._postConfig("feedback/set", token, feedback);
	}

	getFeedbackRatingsReport(token: string, query: ReportQuery) {
		return this._fetchGet<ReportPage<RatingsReportItem>>(
			`/enterprise/modules/feedback/reports/ratings/get?${reportParams(query)}`,
			token,
		);
	}

	getFeedbackComments(token: string, query: ReportQuery) {
		return this._fetchGet<ReportPage<CommentsReportItem>>(
			`/enterprise/modules/feedback/reports/comments/get?${reportParams(query)}`,
			token,
		);
	}

	/** Answers the mark as GES set it: who and when, or none after taking it back. */
	async setFeedbackProcessed(token: string, change: ProcessedChange): Promise<ProcessedFields> {
		if (!this._url) throw new GesError("not-configured");
		const res = await this._request(`${this._url}/enterprise/modules/feedback/reports/processed/set`, {
			method: "POST",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			credentials: "include",
			body: JSON.stringify(change),
		});
		this._checkUnauthorized(res);
		if (!res.ok) throw new GesError(gesErrorCodeByStatus(res.status));
		return res.json();
	}

	/** The comment call of the portal: an administrator of the workspace moderates every catalog. */
	async deleteFeedbackComment(token: string, id: string): Promise<void> {
		if (!this._url) throw new GesError("not-configured");
		const res = await this._request(`${this._url}/enterprise/modules/feedback/comments/delete`, {
			method: "POST",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			credentials: "include",
			body: JSON.stringify({ id }),
		});
		this._checkUnauthorized(res);
		if (!res.ok) throw new GesError(gesErrorCodeByStatus(res.status));
	}

	/** The rating call of the portal, as a comment is deleted: an administrator of the workspace moderates every catalog. */
	async deleteFeedbackRating(token: string, id: string): Promise<void> {
		if (!this._url) throw new GesError("not-configured");
		const res = await this._request(`${this._url}/enterprise/modules/feedback/rating/delete`, {
			method: "POST",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			credentials: "include",
			body: JSON.stringify({ id }),
		});
		this._checkUnauthorized(res);
		if (!res.ok) throw new GesError(gesErrorCodeByStatus(res.status));
	}

	exportFeedbackReport(token: string, kind: FeedbackKind, params: ReportExportParams, signal?: AbortSignal) {
		return this._exportFile(`feedback/reports/${kind}/export`, token, { ...params }, signal);
	}

	getFeedbackCommentThread(token: string, messageId: string) {
		return this._fetchGet<CommentThread>(
			`/enterprise/modules/feedback/reports/comments/thread?${new URLSearchParams({ id: messageId })}`,
			token,
		);
	}

	getFeedbackReportOptions(token: string, list: ReportOptionsList, query: ReportOptionsQuery) {
		return this._fetchGet<ReportOptionsPage>(
			`/enterprise/modules/feedback/reports/${list}/get?${reportParams(query)}`,
			token,
		);
	}

	setScheduledPublishConfig(token: string, config: ScheduledPublishSettings) {
		return this._postConfig("scheduled-publish/set", token, config);
	}

	setMetricsConfig(token: string, metrics: MetricsConfigSettings) {
		return this._postConfig("metrics-config/set", token, metrics);
	}

	setPlugins(token: string, plugins: PluginsSettings) {
		return this._postConfig("plugins/set", token, plugins);
	}

	async checkConnector(): Promise<UsersConnector | null> {
		if (!this._url) return null;
		try {
			const res = await fetch(`${this._url}/sso/connectors/enabled`, { credentials: "include" });
			if (!res.ok && res.status !== 404) return null;
			const body: { type?: string; enabled?: boolean } | null = await res.json().catch(() => null);
			if (res.status === 404) return body?.enabled === false ? "none" : null;
			return body?.type === "db" ? "registry" : "directory";
		} catch (error) {
			logError("enterprise-sso-connectors-failed", error);
			return null;
		}
	}

	async checkGroupsConnector(): Promise<boolean> {
		if (!this._url) return false;
		try {
			const res = await fetch(`${this._url}/sso/connectors/groups/enabled`, { credentials: "include" });
			return res.ok;
		} catch (error) {
			logError("enterprise-sso-groups-failed", error);
			return false;
		}
	}

	async getQuizUsersAnswers(
		token: string,
		limit: number,
		cursor: RequestCursor,
		filters?: QuizTableFilters,
	): Promise<RequestData<QuizTest>> {
		try {
			const baseUrl = `${this._url}/enterprise/modules/quiz/answer/get-with-user`;
			const params = new URLSearchParams({
				limit: limit.toString(),
			});

			if (filters?.users.length) params.set("users", encodeURIComponent(JSON.stringify(filters.users)));
			if (filters?.tests?.length) params.set("tests", encodeURIComponent(JSON.stringify(filters.tests)));
			if (filters?.result?.length) params.set("result", encodeURIComponent(JSON.stringify(filters.result)));
			if (filters?.articleId !== undefined) params.set("articleId", String(filters.articleId));
			if (filters?.hash) params.set("hash", filters.hash);
			if (filters?.from) params.set("from", filters.from.toISOString());
			if (filters?.to) params.set("to", endOfDay(filters.to).toISOString());
			if (cursor) params.set("cursor", encodeURIComponent(JSON.stringify(cursor)));

			const res = await fetch(`${baseUrl}?${params.toString()}`, {
				headers: {
					Authorization: `Bearer ${token}`,
				},
			});
			if (!res.ok) return { data: [], has_more: false, next_cursor: null };
			const result: RequestData<
				Omit<QuizTest, "started_at" | "timed_out"> & { started_at?: string | null; timed_out?: boolean }
			> = await res.json();
			return {
				...result,
				data: result.data.map((row) => ({
					...row,
					started_at: row.started_at ? new Date(row.started_at) : null,
					timed_out: row.timed_out ?? false,
				})),
			};
		} catch (error) {
			logError("enterprise-quiz-results-failed", error);
			return { data: [], has_more: false, next_cursor: null };
		}
	}

	async getQuizForms(token: string): Promise<QuizFormSummary[]> {
		const { data } = await this._fetchGet<{ data: QuizFormSummary[] }>(
			"/enterprise/modules/quiz/forms/list",
			token,
		);
		return data;
	}

	async getQuizFormAnswers(
		token: string,
		articleId: number,
		range: { from?: Date; to?: Date },
	): Promise<QuizFormAnswers> {
		const params = new URLSearchParams({ articleId: String(articleId) });
		if (range.from) params.set("from", range.from.toISOString());
		if (range.to) params.set("to", endOfDay(range.to).toISOString());
		const { data } = await this._fetchGet<{ data: QuizFormAnswers }>(
			`/enterprise/modules/quiz/forms/answers?${params.toString()}`,
			token,
		);
		return data;
	}

	async searchQuizAnsweredUsers(token: string, query: string): Promise<SearchedAnsweredUsers[]> {
		try {
			const params = new URLSearchParams({
				select: '["user_mail"]',
				distinct: "true",
			});
			if (query) params.set("query", query);

			const url = `${this._url}/enterprise/modules/quiz/answer/user/get?${params.toString()}`;

			const res = await fetch(url, {
				headers: {
					Authorization: `Bearer ${token}`,
				},
			});

			if (!res.ok) return [];

			const data: SearchedAnsweredUsersResponse = await res.json();
			return data?.data || [];
		} catch (error) {
			logError("enterprise-quiz-answer-failed", error);
			return [];
		}
	}

	async getQuizDetailedUserAnswers(token: string, id: number): Promise<QuizAttemptData> {
		const params = new URLSearchParams({
			id: String(id),
			select: '["qua.*", "qt.questions as questions"]',
		});
		const res = await fetch(`${this._url}/enterprise/modules/quiz/answer/get?${params.toString()}`, {
			headers: { Authorization: `Bearer ${token}` },
		});
		if (!res.ok) throw new Error(`Attempt ${id} was not loaded: ${res.status}`);
		const row = (await res.json()).data?.[0];
		if (!row?.answers || !row.questions) throw new Error(`Attempt ${id} has no stored answers or questions`);
		return normalizeQuizAttemptData(row);
	}

	async getUsers(query: string, token: string): Promise<searchUserInfo[]> {
		try {
			const res = await fetch(`${this._url}/sso/connectors/getUsers`, {
				method: "POST",
				headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
				body: JSON.stringify({ emailOrCn: query }),
				credentials: "include",
			});
			if (!res.ok) return [];
			const json = await res.json();
			return Array.isArray(json) ? json : [];
		} catch {
			return [];
		}
	}

	async getGroups(query: string, token: string): Promise<searchGroupInfo[]> {
		try {
			const res = await fetch(`${this._url}/sso/connectors/getGroups`, {
				method: "POST",
				headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
				body: JSON.stringify({ groupName: query }),
				credentials: "include",
			});
			if (!res.ok) return [];
			const json = await res.json();
			return Array.isArray(json) ? json : [];
		} catch {
			return [];
		}
	}

	async getGroupsByIds(ids: string[], token: string): Promise<searchGroupInfo[]> {
		if (!ids.length) return [];
		try {
			const res = await fetch(`${this._url}/sso/connectors/getGroupsByIds`, {
				method: "POST",
				headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
				body: JSON.stringify({ ids }),
				credentials: "include",
			});
			if (!res.ok) return [];
			const json = await res.json();
			return Array.isArray(json) ? json : [];
		} catch {
			return [];
		}
	}

	async getUsersByEmails(emails: string[], token: string): Promise<searchUserInfo[]> {
		if (!emails.length) return [];
		try {
			const res = await fetch(`${this._url}/sso/connectors/getUsersByEmails`, {
				method: "POST",
				headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
				body: JSON.stringify({ emails }),
				credentials: "include",
			});
			if (!res.ok) return [];
			const json = await res.json();
			return Array.isArray(json) ? json : [];
		} catch {
			return [];
		}
	}

	async getConfig<T extends keyof ConfigTabMap>(
		tab: T,
		token: string,
		etag?: string,
	): Promise<EtagResult<ConfigTabMap[T]>> {
		return await this._getConfig<ConfigTabMap[T]>(specialConfigNameMap[tab] ?? tab, token, etag);
	}

	private async _fetchGet<T>(path: string, token: string, signal?: AbortSignal): Promise<T> {
		if (!this._url) throw new GesError("not-configured");
		const response = await this._request(`${this._url}${path}`, {
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			credentials: "include",
			signal,
		});
		this._checkUnauthorized(response);
		if (!response.ok) throw new GesError(gesErrorCodeByStatus(response.status));
		return this._parseJson<T>(response);
	}

	private _getConfig<T>(name: string, token: string, etag?: string): Promise<EtagResult<T>> {
		const url = `${this._url}/enterprise/config/${name}/get`;
		return name === "mail"
			? this._withMailConfigDeadline((signal) => this._getWithEtag<T>(url, token, etag, signal))
			: this._getWithEtag<T>(url, token, etag);
	}

	private async _withMailConfigDeadline<T>(request: (signal: AbortSignal) => Promise<T>): Promise<T> {
		const controller = new AbortController();
		const timeout = setTimeout(
			() => controller.abort(new DOMException("Mail settings request timed out", "TimeoutError")),
			MAIL_CONFIG_REQUEST_TIMEOUT_MS,
		);
		try {
			return await request(controller.signal);
		} finally {
			clearTimeout(timeout);
		}
	}

	private async _getWithEtag<T>(
		url: string,
		token: string,
		etag?: string,
		signal?: AbortSignal,
	): Promise<EtagResult<T | null>> {
		if (!this._url || !token) throw new GesError("not-configured");

		const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
		if (etag) headers["If-None-Match"] = etag;

		const res = await this._request(url, { headers, credentials: "include", signal });
		this._checkUnauthorized(res);

		if (res.status === 304) return { data: null, etag: etag ?? null, notModified: true };
		if (!res.ok) throw new GesError(gesErrorCodeByStatus(res.status));

		return { data: await this._parseJson<T>(res), etag: res.headers.get("ETag"), notModified: false };
	}

	private async _postConfig(
		endpoint: string,
		token: string,
		body: unknown,
		signal?: AbortSignal,
		retry: RetryPolicy = SAVE_RETRY,
	): Promise<void> {
		await this._postConfigResponse(endpoint, token, body, retry, signal);
	}

	private async _postConfigResponse(
		endpoint: string,
		token: string,
		body: unknown,
		retry: RetryPolicy = SAVE_RETRY,
		signal?: AbortSignal,
	): Promise<Response> {
		if (!this._url) throw new GesError("not-configured");

		const res = await this._request(
			`${this._url}/enterprise/config/${endpoint}`,
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify(body),
				credentials: "include",
				signal,
			},
			retry,
		);
		this._checkUnauthorized(res);
		if (!res.ok) throw new GesError(await gesErrorCodeByResponse(res));
		return res;
	}

	private async _request(url: string, init: RequestInit, retry: RetryPolicy = REQUEST_RETRY): Promise<Response> {
		let lastResponse: Response;
		let lastError: unknown;
		let request = init;

		const response = await withRetries<Response>(
			async () => {
				init.signal?.throwIfAborted();
				try {
					const res = await fetch(url, request);
					if (!isRetryableStatus(res.status, retry)) return { type: "success", value: res };
					lastResponse = res;
				} catch (error) {
					init.signal?.throwIfAborted();
					lastError = error;
				}
				if (retry.body && request === init) request = { ...init, body: retry.body() };
				return { type: "continue" };
			},
			retry.maxAttempts ?? REQUEST_RETRY_COUNT,
			REQUEST_RETRY_DELAY_MS,
		);

		if (response) return response;
		if (lastResponse) return lastResponse;
		throw new GesError("offline", { cause: lastError });
	}

	private async _parseJson<T>(response: Response): Promise<T> {
		try {
			return (await response.json()) as T;
		} catch (error) {
			throw new GesError("malformed", { cause: error });
		}
	}
}

export default EnterpriseService;
