import { stripMarkup } from "@components/Atoms/RichText/parseRichText";
import { type AiAgentModelsResponse, parseAiAgentModelsResponse } from "@ext/agent/llm/agentLlmModel";
import type {
	QuizAnswerCreate,
	QuizTestCreate,
} from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import { GesError, gesErrorCodeByStatus, requestGes } from "@ext/enterprise/errors/GesError";
import { EnterpriseErrorCode } from "@ext/enterprise/errors/getEnterpriseErrors";
import type { AvailableCatalog } from "@ext/enterprise/types/AvailableCatalog";
import type UserSettings from "@ext/enterprise/types/UserSettings";
import type { EnterpriseWorkspaceConfig } from "@ext/enterprise/types/UserSettings";
import type { CatalogRepositoryNameResponse } from "@ext/enterpriseCommon/logic/Catalog/InitNewCatalogResult";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import httpCause from "@ext/errorHandlers/logic/httpCause";
import t from "@ext/localization/locale/translate";
import type { QuizUser } from "@ext/markdown/elements/answer/types";
import type UserInfo from "@ext/security/logic/User/UserInfo";
import type Theme from "@ext/Theme/Theme";
import type { WorkspaceLayoutItem } from "@ext/workspace/WorkspaceConfig";
import type { CheckChunk, CheckSuggestion } from "@ics/gx-vector-search";
import type { AccessTokenItem } from "../enterpriseCommon/components/accessTokens/types/AccessTokensComponentTypes";
import { EnterpriseAuthResult } from "./types/EnterpriseAuthResult";

export type CatalogRepositoryNameQuery = { group?: string } & ({ catalogTitle: string } | { repositoryName: string });

export type CatalogRepositoryNameRequest = CatalogRepositoryNameQuery & { localCatalogRepositoryNames: string[] };

export type ResponseError = {
	code: number;
	message: string;
};

type GesResult<T> = { data?: T; cause?: Error };
export type AiAgentHealthcheckVerdict = "available" | "unavailable" | "failed";

const AI_AGENT_REFUSED_STATUSES = [401, 402, 403];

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

class EnterpriseApi {
	constructor(private _gesUrl: string) {}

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
			return res.status === 200 ? EnterpriseAuthResult.Permitted : EnterpriseAuthResult.Forbidden;
		} catch {
			return EnterpriseAuthResult.Error;
		}
	}

	async saveWorkspaceLayout(
		token: string,
		items: WorkspaceLayoutItem[],
		widgets?: import("@ext/workspace/layout/widgetDocuments").WidgetDocument[],
	): Promise<void> {
		await requestGes("POST", () =>
			fetch(`${this._gesUrl}/enterprise/config/workspace/layout/set`, {
				method: "POST",
				headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
				body: JSON.stringify(widgets?.length ? { items, widgets } : items),
				credentials: "include",
			}),
		);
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
			console.error(await res.json());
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
			console.error(await res.json());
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
			console.warn(`Enterprise logout fallback for ${url}: ${res.status} ${res.statusText}`);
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
			console.error(e);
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
			if (res.status === 409)
				throw new DefaultError(t("enterprise.init-repo.already-exists"), httpCause("POST", res), {
					titleTemplate: { key: "enterprise.init-repo.already-exists-title", values: {} },
				});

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
				console.warn(`Failed to get catalog logo for ${repo}: ${res.status}`);
				return null;
			}

			return await res.blob();
		} catch (e) {
			console.error(`Failed to get catalog logo for ${repo}:`, e);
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
			if (configHash) {
				url.searchParams.append("hash", configHash);
				// Tells GES the hash counts the dictionary of search synonyms, which older clients do not know.
				if (withSynonyms) url.searchParams.append("synonyms", "1");
			}

			const res = await fetch(url.toString(), { credentials: "include" });

			if (!res.ok || res.status !== 200) return;

			return await res.json();
		} catch (e) {
			console.error("Failed to get workspace config:", e);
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

	async existsQuizTest(token: string, testId: number): Promise<boolean> {
		try {
			const res = await fetch(
				`${this._gesUrl}/enterprise/modules/quiz/test/exist?id=${encodeURIComponent(testId)}`,
				{
					headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
				},
			);

			if (!res.ok) return false;

			return await res.json();
		} catch {
			return false;
		}
	}

	async addQuizTest(token: string, test: QuizTestCreate): Promise<boolean> {
		const res = await fetch(`${this._gesUrl}/enterprise/modules/quiz/test/add`, {
			method: "POST",
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
			body: JSON.stringify(test),
		});

		if (!res.ok) return false;

		return await res.json();
	}

	async addQuizAnswer(token: string, answer: QuizAnswerCreate): Promise<boolean> {
		const res = await fetch(`${this._gesUrl}/enterprise/modules/quiz/answer/add`, {
			method: "POST",
			headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
			body: JSON.stringify(answer),
		});

		if (!res.ok) return false;

		return await res.json();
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

	async getQuizTestByUser(token: string, testId: number, userMail: string): Promise<QuizAnswerCreate["answers"]> {
		try {
			const res = await fetch(
				`${this._gesUrl}/enterprise/modules/quiz/answer/get-by-user?test_id=${encodeURIComponent(
					testId,
				)}&user_mail=${encodeURIComponent(userMail)}`,
				{
					headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
				},
			);

			if (!res.ok) return [];

			return (await res.json())?.data;
		} catch {
			return [];
		}
	}
}

export default EnterpriseApi;
