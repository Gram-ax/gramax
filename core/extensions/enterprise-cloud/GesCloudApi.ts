import { getConfig } from "@app/config/AppConfig";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import resolveModule from "@app/resolveModule/frontend";
import { type AiAgentModelsResponse, parseAiAgentModelsResponse } from "@ext/agent/llm/agentLlmModel";
import { GesError, gesErrorCodeByResponse, gesErrorCodeByStatus, requestGes } from "@ext/enterprise/errors/GesError";
import type {
	AvailableCatalog,
	AvailableCatalogsResponse,
	CatalogTitleCheckResult,
} from "@ext/enterprise/types/AvailableCatalog";
import type UserSettings from "@ext/enterprise/types/UserSettings";
import type { GesCloudInvoice } from "@ext/enterprise-cloud/components/organizationSettings/settings/documents/types/GesCloudDocumentsComponentTypes";
import type {
	GesCloudMember,
	MemberTarget,
} from "@ext/enterprise-cloud/components/organizationSettings/settings/members/types/GesCloudUsersComponentTypes";
import type { GesCloudCatalogInitData } from "@ext/enterprise-cloud/types/GesCloudCatalogInitData";
import type { StaticSiteCopy } from "@ext/enterprise-cloud/types/StaticSiteCopy";
import type { GesCloudTrackedAnalyticsEvent } from "@ext/enterprise-cloud/ui-logic/analytics/GesCloudAnalytics";
import type { AccessTokenItem } from "@ext/enterpriseCommon/components/accessTokens/types/AccessTokensComponentTypes";
import RepositoryAlreadyExistsError from "@ext/enterpriseCommon/logic/Catalog/RepositoryAlreadyExistsError";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import httpCause from "@ext/errorHandlers/logic/httpCause";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import t from "@ext/localization/locale/translate";
import { Level, span, traced } from "@ext/loggers/opentelemetry";
import type UserInfo from "@ext/security/logic/User/UserInfo";
import type Theme from "@ext/Theme/Theme";
import type { HomeLayoutEditScope } from "@ext/workspace/layout/homeLayoutTypes";
import type { WidgetDocument, WidgetPayload } from "@ext/workspace/layout/widgetDocuments";
import { validWidgetDocument } from "@ext/workspace/layout/widgetDocuments";
import { isWidgetHash, isWidgetId, isWidgetResourceName } from "@ext/workspace/layout/widgetFiles";
import type { WorkspaceLayoutItem } from "@ext/workspace/WorkspaceConfig";
import type { HttpFetchOptions } from "../../../apps/tauri/src/window/commands";
import type { ResourcesSettings } from "../enterprise/components/admin/settings/resources/types/ResourcesComponent";
import type { Settings } from "../enterprise/types/EnterpriseAdmin";
import type { UserCatalogPropsSet } from "../enterpriseCommon/logic/user/UserCatalogProps";
import type { MoneyValue } from "./types/MoneyValue";

const AVAILABLE_CATALOGS_TIMEOUT_MS = 30_000;
const CATALOG_LOGO_TIMEOUT_MS = 10_000;

/** Cloud receives HTML content only in widget payloads, including for widgets inside sections. */
const withoutHtmlContent = (items: WorkspaceLayoutItem[]): WorkspaceLayoutItem[] =>
	items.map((item) => {
		if (item.type === "section") return { ...item, items: withoutHtmlContent(item.items) };
		if (item.type !== "widget" || item.widget !== "html") return item;
		const { html: _html, ...props } = item.props;
		return { ...item, props };
	});

interface GetMembersResponse {
	members: GesCloudMember[];
}

type StaticSiteJobKind = "build" | "unpublish" | "indexing";
type StaticSiteEventType = "published" | "republished" | "unpublished" | "indexing_enabled" | "indexing_disabled";

export interface StaticSiteEventRecord {
	id: string;
	type: StaticSiteEventType;
	branch: string | null;
	/** `null` when the user who triggered the change is gone or unknown. */
	actor: { name: string; email: string } | null;
	createdAt: string;
}

/** A site of the catalog, a section or an article. */
export interface StaticSiteState {
	/** The path in the repository: `""` for the catalog, a section's folder or an article's `.md` file. */
	scopePath: string;
	/** `null` until a build succeeds. */
	url: string | null;
	branch: string;
	searchIndexing: boolean;
	/** `cancelRequested` while a running build waits for its launcher to stop. */
	activeBuild: { kind: StaticSiteJobKind; cancelRequested: boolean } | null;
	/** The last finished build failed; the site, if published, still shows its last build. */
	lastFailure: { kind: StaticSiteJobKind; errorCode: string | null; finishedAt: string } | null;
}

export type GesCloudInviteWorkspaceRole = "reader" | "editor";
export type GesCloudInviteMembershipRole = "admin" | "member";

export type InviteMemberErrorReason =
	| "SubscriptionRequired"
	| "SubscriptionPastDue"
	| "SubscriptionSuspended"
	| "SeatPurchaseRequired"
	| "InvalidRole"
	| "AdminRequiresEditorRole"
	| "AdminRequiresOwner"
	| "EditorRoleRequiresWorkspaceEditor"
	| "AlreadyMember"
	| "AlreadyInvited"
	| "UnknownError";

export class InviteMemberError extends Error {
	constructor(
		message: string,
		public readonly reason: InviteMemberErrorReason,
	) {
		super(message);
	}
}

export interface GesCloudUserWithPermissions {
	info: UserInfo;
	workspacePermissions: string[];
	catalogsPermissions: { [catalogName: string]: string[] };
	catalogsProps: UserCatalogPropsSet;
}

interface GetInvoicesResponse {
	invoices: GesCloudInvoice[];
}

export interface GesCloudDesktopData {
	url: string;
	organizationId: string | null;
}

export interface GesCloudDesktopHandoff {
	code: string;
	organizationUrl: string;
}

/** `unauthorized`: the app session is gone; `forbidden`: the user has no access to the organization. */
export type GesCloudHandoffRefusalReason = "unauthorized" | "forbidden";

export class GesCloudHandoffRefusal extends Error {
	constructor(readonly reason: GesCloudHandoffRefusalReason) {
		super(`Failed to create handoff: ${reason}`);
		this.name = "GesCloudHandoffRefusal";
	}
}

export class SubscriptionCancelScheduledError extends Error {
	constructor() {
		super("Subscription cancellation is scheduled");
		this.name = "SubscriptionCancelScheduledError";
	}
}

export class PendingPaymentError extends Error {
	constructor(readonly hasOtherSeatsCount: boolean) {
		super("Another subscription payment is pending");
		this.name = "PendingPaymentError";
	}
}

export type CancelSubscriptionResult = "canceled" | "pending-payment" | "not-active";

export type ResumeSubscriptionResult = "resumed" | "not-active" | "period-ended";

const readReason = async (res: Response): Promise<string | undefined> => {
	const body = (await res.json().catch(() => null)) as { reason?: string } | null;
	return body?.reason;
};

const toBillingChangeConflict = async (res: Response): Promise<Error> => {
	const reason = await readReason(res);
	if (reason === "SUBSCRIPTION_CANCEL_SCHEDULED") return new SubscriptionCancelScheduledError();
	if (reason === "PENDING_PAYMENT_EXISTS") return new PendingPaymentError(false);
	if (reason === "PENDING_PAYMENT_SEATS_MISMATCH") return new PendingPaymentError(true);
	return new GesError("invalid", { cause: httpCause("POST", res) });
};

export type GesCloudSentEmailCode = {
	codeLength: number;
	throttleReason: GesCloudEmailCodeThrottleReason;
	retryAfterSeconds: number;
};

export type GesCloudSendEmailCodeResult =
	| ({ resultType: "sent" } & GesCloudSentEmailCode)
	| { resultType: "rejected"; reason: "invalidEmail" }
	| { resultType: "rejected"; reason: GesCloudEmailCodeThrottleReason; retryAfterSeconds: number };

export type GesCloudEmailCodeThrottleReason = "tooFrequent" | "sendLimitReached" | "serviceBusy";

type GesCloudEmailCodeLimitScope = "email" | "emailBlock" | "service";

const EMAIL_CODE_THROTTLE_REASONS: Record<GesCloudEmailCodeLimitScope, GesCloudEmailCodeThrottleReason> = {
	email: "tooFrequent",
	emailBlock: "sendLimitReached",
	service: "serviceBusy",
};

export type GesCloudVerifyEmailCodeWebParams = { email: string; code: string; client: "web"; from: string };

export type GesCloudVerifyEmailCodeDesktopParams = { email: string; code: string; client: "desktop" };

export type GesCloudEmailCodeRejection =
	| { resultType: "rejected"; reason: "invalidCode"; attemptsLeft: number }
	| { resultType: "rejected"; reason: "codeExpired" }
	| { resultType: "rejected"; reason: "gitMaintenance" };

const GIT_MAINTENANCE_REASON = "git-maintenance";

const isGitMaintenance = async (res: Response): Promise<boolean> =>
	res.status === 503 && (await readReason(res)) === GIT_MAINTENANCE_REASON;

const gitMaintenanceError = (method: "POST", res: Response) =>
	new GitError(GitErrorCode.GitServerMaintenanceError, httpCause(method, res), {});

export interface GesCloudStatus {
	gitMaintenance: boolean;
}

type EmailCodeRejectionResponse = { reason: "invalid"; attemptsLeft: number } | { reason: "expired" };

const EMAIL_CODE_REQUEST_TIMEOUT_MS = 30_000;

export interface OrganizationInfo {
	id: string;
	name: string;
	redirectUrl: string;
	current: boolean;
	apiUrl: string;
	canEdit?: boolean;
	isOwner?: boolean;
}

export type OrganizationListItem =
	| {
			type: "organization";
			organizationInfo: OrganizationInfo;
	  }
	| {
			type: "invite";
			organizationInfo: { id: string; name: string; redirectUrl: string; apiUrl: string };
			redirectUrl: string;
	  };

export class OwnedOrganizationsLimitError extends GesError {
	constructor(
		readonly limit?: number,
		options?: { cause?: unknown },
	) {
		super("owned-organizations-limit-exceeded", options);
		this.name = "OwnedOrganizationsLimitError";
	}
}

export interface CreateOrganizationResponse {
	organizationId: string;
	redirectUrl: string;
	apiUrl: string;
}

export interface DeleteOrganizationResponse {
	organizationId: string;
	redirectUrl: string;
}

interface GetUserOrganizationsResponse {
	organizations: OrganizationListItem[];
}

export interface Organization {
	id: string;
	name: string;
}

interface GetOrganizationResponse {
	organization: Organization;
}

export interface GetCatalogRepositoryNameResponse {
	repositoryName: string;
	isRepositoryNameAlreadyExists: boolean;
}

export type SubscriptionStatusCode = "active" | "past_due" | "suspended";
export type SubscriptionPlanCode = "free" | "paid";
export type BillingPeriodCode = "month" | "year";
export type BillingModeCode = "individual" | "legal_entity";
export type PaymentChannelCode = "online_payment" | "bank_transfer";

export interface GesCloudSubscription {
	status: SubscriptionStatusCode;
	plan: SubscriptionPlanCode;
	billingPeriod: BillingPeriodCode | null;
	billingMode: BillingModeCode;
	seatsInfo: {
		maxSeats: number;
		freeSeatsLimit: number;
		occupiedSeats: number;
	};
	currency: string;
	nextChargeAt: string | null;
	nextChargeAmount: string;
	willBecomeFree: boolean;
	currentPeriodEnd: string | null;
	cancelScheduledAt: string | null;
	hasPaymentMethod: boolean;
}

export type GesCloudPaymentDetails =
	| { type: "subscription"; plan: SubscriptionPlanCode; billingPeriod: BillingPeriodCode; seats: number }
	| { type: "seat_addition"; plan: SubscriptionPlanCode; addedSeats: number }
	| { type: "ai_wallet_topup" };

export interface GesCloudPayment {
	date: string;
	kind: string;
	amount: string;
	currency: string;
	status: string;
	details: GesCloudPaymentDetails | null;
}

export interface GesCloudTariff {
	planCode: string;
	billingPeriod: string;
	monthsPerPeriod: number;
	pricePerMonth: MoneyValue;
	paymentPerPeriod: string;
	currency: string;
}

export interface GesCloudTariffs {
	tariffs: GesCloudTariff[];
}

export interface GesCloudPaymentInfo {
	paymentPerPeriod: string;
	editorsCount: number;
	payNowAmount: string;
	currency: string;
	billingPeriod: string;
	nextChargeAt: string | null;
	remainingDays: number | null;
	periodDays: number | null;
}

export interface GesCloudChangePeriodPaymentInfo {
	editorsCount: number;
	pricePerEditorPerPeriod: MoneyValue;
	paymentPerPeriod: string;
	payNowAmount: MoneyValue;
	currency: string;
	billingPeriod: string;
	prorationCredit: MoneyValue;
}

export type GesCloudRecoverPaymentInfo =
	| {
			type: "recoverPaid";
			editorsCount: number;
			pricePerEditorPerPeriod: string;
			paymentPerPeriod: string;
			payNowAmount: string;
			currency: string;
			billingPeriod: string;
	  }
	| {
			type: "resetToFree";
			editorsCount: number;
			freeSeatsLimit: number;
	  };

export type RecoverFromSuspendedResult =
	| { status: "ok" }
	| { status: "pending" }
	| { status: "redirect"; redirectUrl: string; paymentId: string }
	| { status: "invoice"; invoiceId: string };

export type ChangeBillingPeriodResult =
	| { status: "reserved" }
	| { status: "pending" }
	| { status: "redirect"; redirectUrl: string; paymentId: string }
	| { status: "invoice"; invoiceId: string };

export interface GesCloudPaymentMethodCard {
	last4: string;
	expiryMonth: string;
	expiryYear: string;
	cardType: string;
}

export interface GesCloudPaymentMethod {
	id: string;
	type: "bank_card" | "sberbank" | "sbp" | "tinkoff_bank" | "alfa_pay" | "other";
	isDefault: boolean;
	label: string | null;
	card: GesCloudPaymentMethodCard | null;
}

export type PaymentMethodBindingStatus = "none" | "pending" | "active" | "inactive";

export interface BindPaymentMethodResult {
	status: "redirect";
	confirmationUrl: string;
}

export type PurchaseSeatResult =
	| { status: "reserved" }
	| { status: "pending" }
	| { status: "redirect"; redirectUrl?: string; paymentId?: string }
	| { status: "invoice"; invoiceId: string };

export interface GesCloudInvoicePdf {
	data: Blob;
	fileName: string;
}

export interface GesCloudAiWallet {
	balance: string;
	currency: string;
	billingMode: BillingModeCode;
}

export interface GesCloudMemberAiAgentAccess {
	email: string;
	name: string;
	isOwner: boolean;
	isAdmin: boolean;
	aiAgentAccess: boolean;
}

interface GetMembersAiAgentAccessResponse {
	members: GesCloudMemberAiAgentAccess[];
}

export type TopUpAiWalletResult =
	| { status: "succeeded" }
	| { status: "pending" }
	| { status: "redirect"; redirectUrl?: string; paymentId?: string }
	| { status: "invoice"; invoiceId: string };

export type BillingRequisitesInput =
	| {
			type: "company";
			documentEmail: string;
			inn: string;
			kpp: string;
	  }
	| {
			type: "individual_entrepreneur";
			documentEmail: string;
			inn: string;
			kpp?: unknown;
	  };

export type FoundBillingRequisites = BillingRequisitesInput & {
	fullName: string;
	registeredAddress: string;
};

export type GesCloudAiAgentHealthcheckResult =
	| { available: true }
	| { available: false; reason: "balance_empty" | "access_denied" | "access_restricted" | "unavailable" };

interface GesCloudAiAgentErrorResponse {
	error: { code: string; message: string };
}

const AI_AGENT_ACCESS_REASON_BY_ERROR_CODE: Partial<Record<string, "access_denied" | "access_restricted">> = {
	ai_agent_access_denied: "access_denied",
	ai_access_restricted: "access_restricted",
};

export type GesCloudAdditionalSsoProviderCode = "google";

interface GetSsoProvidersResponse {
	providers: Array<{
		code: GesCloudAdditionalSsoProviderCode;
	}>;
}

export class GesCloudApi {
	private _gesCloudUrl: string;
	private readonly _fetchMode: "desktop" | "web" = "web";

	static async getCloudInstanceUrl(signal?: AbortSignal): Promise<string | undefined> {
		if (!getConfig().isRelease) return "https://app.dev-cloud.gram.ax/";

		try {
			const response = await fetch("https://gram.ax/cloud-instance.txt", { signal });
			if (!response.ok) return;
			const url = (await response.text()).trim();
			if (!URL.canParse(url)) return;
			return url;
		} catch {
			return;
		}
	}

	constructor(gesCloudUrl: string) {
		this._gesCloudUrl = gesCloudUrl.endsWith("/") ? gesCloudUrl.slice(0, -1) : gesCloudUrl;
		if (getExecutingEnvironment() === "tauri") this._fetchMode = "desktop";
	}

	async healthcheckAiAgent(): Promise<GesCloudAiAgentHealthcheckResult> {
		try {
			const res = await this._fetch(`${this._gesCloudUrl}/ai-agent/healthcheck`, {
				method: "GET",
				credentials: "include",
			});
			if (res.status === 402) return { available: false, reason: "balance_empty" };
			if (res.status === 403) {
				const { error } = (await res.json()) as GesCloudAiAgentErrorResponse;
				const reason = AI_AGENT_ACCESS_REASON_BY_ERROR_CODE[error.code];
				if (reason) return { available: false, reason };
			}
			if (!res.ok) return { available: false, reason: "unavailable" };

			const data = (await res.json()) as { type?: string };
			return data?.type === "ok" ? { available: true } : { available: false, reason: "unavailable" };
		} catch {
			return { available: false, reason: "unavailable" };
		}
	}

	async listAiAgentModels(): Promise<AiAgentModelsResponse | null> {
		try {
			const res = await this._fetch(`${this._gesCloudUrl}/ai-agent/models`, {
				method: "GET",
				credentials: "include",
			});
			if (!res.ok) return null;

			return parseAiAgentModelsResponse(await res.json());
		} catch {
			return null;
		}
	}

	async getStatus(signal?: AbortSignal): Promise<GesCloudStatus> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/status`, {
				method: "GET",
				credentials: "include",
				signal,
			}),
		);
		return (await res.json()) as GesCloudStatus;
	}

	async getSsoProviders(): Promise<GesCloudAdditionalSsoProviderCode[]> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/sso/providers`, {
				method: "GET",
				credentials: "include",
			}),
		);

		const data = (await res.json()) as Partial<GetSsoProvidersResponse>;
		return data.providers?.map((provider) => provider.code) ?? [];
	}

	async getCatalogInitData(): Promise<GesCloudCatalogInitData> {
		const res = await requestGes("POST", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/catalog/get-init-data`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				credentials: "include",
			}),
		);
		return res.json();
	}

	async getCatalogRepositoryName(
		catalogTitle: string,
		localCatalogRepositoryNames: string[],
	): Promise<GetCatalogRepositoryNameResponse> {
		const res = await requestGes(
			"POST",
			() =>
				this._fetch(`${this._gesCloudUrl}/enterprise-cloud/catalog/repository-name`, {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
					},
					body: JSON.stringify({ catalogTitle, localCatalogRepositoryNames }),
					credentials: "include",
				}),
			[503],
		);
		if (await isGitMaintenance(res)) throw gitMaintenanceError("POST", res);
		if (res.status === 503) throw new GesError("unavailable", { cause: httpCause("POST", res) });

		const data: GetCatalogRepositoryNameResponse = await res.json();
		return data;
	}

	async buildStaticSite(
		resourceId: string,
		scopePath: string,
		branch: string,
		searchIndexing: boolean,
	): Promise<void> {
		await requestGes("POST", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/catalog/static-site`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ resourceId, scopePath, branch, searchIndexing }),
				credentials: "include",
			}),
		);
	}

	async unpublishStaticSite(resourceId: string, scopePath: string): Promise<void> {
		await requestGes("POST", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/catalog/static-site-unpublish`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ resourceId, scopePath }),
				credentials: "include",
			}),
		);
	}

	async cancelStaticSiteBuild(resourceId: string, scopePath: string): Promise<void> {
		await requestGes("POST", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/catalog/static-site/cancel`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ resourceId, scopePath }),
				credentials: "include",
			}),
		);
	}

	async setStaticSiteSearchIndexing(resourceId: string, scopePath: string, searchIndexing: boolean): Promise<void> {
		await requestGes("POST", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/catalog/static-site-search-indexing`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ resourceId, scopePath, searchIndexing }),
				credentials: "include",
			}),
		);
	}

	/** The sites of the catalog that are published, or being published or taken down. */
	async getStaticSites(resourceId: string): Promise<StaticSiteState[]> {
		const res = await requestGes("GET", () =>
			this._fetch(
				`${this._gesCloudUrl}/enterprise-cloud/catalog/static-sites?resourceId=${encodeURIComponent(resourceId)}`,
				{ credentials: "include" },
			),
		);
		return res.json();
	}

	/** The latest events first. */
	async getStaticSiteEvents(resourceId: string, scopePath: string): Promise<StaticSiteEventRecord[]> {
		const query = new URLSearchParams({ resourceId, scopePath });
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/catalog/static-site-events?${query}`, {
				credentials: "include",
			}),
		);
		return res.json();
	}

	/** `null` when the site is not published or cannot be copied. */
	async getStaticSiteCopy(siteId: string): Promise<StaticSiteCopy | null> {
		const query = new URLSearchParams({ siteId });
		const res = await requestGes(
			"GET",
			() =>
				this._fetch(`${this._gesCloudUrl}/enterprise-cloud/catalog/static-site-copy?${query}`, {
					credentials: "include",
				}),
			[404],
		);
		if (res.status === 404) return null;
		return res.json();
	}

	/** The files of a published site as a tar stream. */
	async getStaticSiteCopyArchive(siteId: string, signal: AbortSignal): Promise<ReadableStream<Uint8Array>> {
		const query = new URLSearchParams({ siteId });
		const res = await requestGes("GET", () =>
			this._fetch(
				`${this._gesCloudUrl}/enterprise-cloud/catalog/static-site-copy-archive?${query}`,
				{ credentials: "include", signal },
				{ timeout: { type: "off" } },
			),
		);
		if (!res.body) throw new Error("Static site copy archive response has no body");
		return res.body;
	}

	async getAvailableCatalogs(): Promise<AvailableCatalog[]> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/catalog/available`, {
				credentials: "include",
				signal: AbortSignal.timeout(AVAILABLE_CATALOGS_TIMEOUT_MS),
			}),
		);

		const data: AvailableCatalogsResponse = await res.json();
		return data.catalogs ?? [];
	}

	async checkCatalogTitle(title: string, excludeRepos: string[]): Promise<CatalogTitleCheckResult> {
		const res = await requestGes(
			"POST",
			() =>
				this._fetch(`${this._gesCloudUrl}/enterprise-cloud/catalog/check-title`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ title, excludeRepos }),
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

	async getCatalogLogo(repo: string, theme: Theme): Promise<Blob | null> {
		try {
			const query = new URLSearchParams({ repo, theme });
			const res = await this._fetch(`${this._gesCloudUrl}/enterprise-cloud/catalog/logo?${query.toString()}`, {
				credentials: "include",
				signal: AbortSignal.timeout(CATALOG_LOGO_TIMEOUT_MS),
			});
			return res.ok ? await res.blob() : null;
		} catch {
			return null;
		}
	}

	async inviteMember(payload: {
		email: string;
		workspaceRole: GesCloudInviteWorkspaceRole;
		membershipRole: GesCloudInviteMembershipRole;
		aiAgentAccess: boolean;
		resources: ResourcesSettings[];
	}): Promise<void> {
		const res = await this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/members/invite`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify(payload),
			credentials: "include",
		});

		if (!res.ok) {
			const data = (await res.json().catch(() => null)) as { reason?: string; message?: string } | null;
			throw new InviteMemberError(
				data?.message ?? `Failed to invite user: ${res.status}`,
				(data?.reason as InviteMemberErrorReason) ?? "UnknownError",
			);
		}
	}

	async getMembers(): Promise<GesCloudMember[]> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/members/get`, {
				credentials: "include",
			}),
		);

		const data: GetMembersResponse = await res.json();
		return data.members;
	}

	async getSubscription(): Promise<GesCloudSubscription> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/subscription`, {
				credentials: "include",
			}),
		);

		return res.json();
	}

	async getPayments(): Promise<GesCloudPayment[]> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/payments`, {
				credentials: "include",
			}),
		);

		const data: { payments: GesCloudPayment[] } = await res.json();
		return data.payments;
	}

	async getTariffs(): Promise<GesCloudTariffs> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/tariffs`, {
				credentials: "include",
			}),
		);

		return res.json();
	}

	async getInvoices(): Promise<GesCloudInvoice[]> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/legal-entity/invoices/get`, {
				credentials: "include",
			}),
		);

		const data: GetInvoicesResponse = await res.json();
		return data.invoices;
	}

	async getPrePurchaseSeatsInfo(
		seatsCount: number,
		billingPeriod?: string,
		signal?: AbortSignal,
	): Promise<GesCloudPaymentInfo> {
		const query = new URLSearchParams({ seatsCount: String(seatsCount) });
		if (billingPeriod) query.set("billingPeriod", billingPeriod);

		const res = await requestGes("GET", () =>
			this._fetch(
				`${this._gesCloudUrl}/enterprise-cloud/organization/billing/seats/purchase/info?${query.toString()}`,
				{ credentials: "include", signal },
			),
		);

		return res.json();
	}

	async purchaseSeat(
		idempotenceKey: string,
		payload: {
			totalSeatsCount: number;
			billingPeriod?: string;
			returnUrl?: string;
			paymentChannel: PaymentChannelCode;
		},
	): Promise<PurchaseSeatResult> {
		const res = await requestGes(
			"POST",
			() =>
				this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/seats/purchase`, {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"Idempotence-Key": idempotenceKey,
					},
					body: JSON.stringify({
						totalSeatsCount: payload.totalSeatsCount,
						billingPeriod: payload.billingPeriod,
						returnUrl: payload.returnUrl,
						paymentChannel: payload.paymentChannel,
					}),
					credentials: "include",
				}),
			[409],
		);
		if (res.status === 409) throw await toBillingChangeConflict(res);

		return res.json();
	}

	async getInvoicePdf(invoiceId: string): Promise<GesCloudInvoicePdf> {
		const query = new URLSearchParams({ invoiceId });
		const res = await requestGes("GET", () =>
			this._fetch(
				`${this._gesCloudUrl}/enterprise-cloud/organization/billing/legal-entity/invoices/pdf?${query.toString()}`,
				{ credentials: "include" },
			),
		);

		return {
			data: await res.blob(),
			fileName: this._getInvoiceFileName(res.headers.get("Content-Disposition"), invoiceId),
		};
	}

	async getAiWallet(): Promise<GesCloudAiWallet> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/ai-wallet`, {
				credentials: "include",
			}),
		);

		return res.json();
	}

	async topUpAiWallet(
		idempotenceKey: string,
		payload: { amount: number; currency: string; returnUrl?: string; paymentChannel?: PaymentChannelCode },
	): Promise<TopUpAiWalletResult> {
		const res = await requestGes("POST", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/ai-wallet/top-up`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"Idempotence-Key": idempotenceKey,
				},
				body: JSON.stringify({
					amount: payload.amount,
					currency: payload.currency,
					returnUrl: payload.returnUrl,
					paymentChannel: payload.paymentChannel,
				}),
				credentials: "include",
			}),
		);

		return res.json();
	}

	async searchLegalEntityRequisites(query: string, signal: AbortSignal): Promise<FoundBillingRequisites[]> {
		const res = await requestGes("POST", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/legal-entities/search`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					query,
				}),
				credentials: "include",
				signal,
			}),
		);

		const requisites: FoundBillingRequisites[] = (await res.json()).result;

		return requisites;
	}

	async switchToLegalEntity(requisites: BillingRequisitesInput): Promise<void> {
		await requestGes("POST", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/legal-entity/switch`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify(requisites),
				credentials: "include",
			}),
		);
	}

	async cancelSubscription(paymentChannel?: PaymentChannelCode): Promise<CancelSubscriptionResult> {
		const res = await requestGes(
			"POST",
			() =>
				this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/subscription/cancel`, {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
					},
					body: JSON.stringify({ paymentChannel }),
					credentials: "include",
				}),
			[409],
		);
		if (res.status !== 409) return "canceled";

		switch (await readReason(res)) {
			case "CANCEL_ALREADY_SCHEDULED":
				return "canceled";
			case "PENDING_PAYMENT_EXISTS":
				return "pending-payment";
			case "SUBSCRIPTION_NOT_ACTIVE":
				return "not-active";
			default:
				throw new GesError("invalid", { cause: httpCause("POST", res) });
		}
	}

	async resumeSubscription(): Promise<ResumeSubscriptionResult> {
		const res = await requestGes(
			"POST",
			() =>
				this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/subscription/resume`, {
					method: "POST",
					credentials: "include",
				}),
			[409],
		);
		if (res.status !== 409) return "resumed";

		switch (await readReason(res)) {
			case "CANCEL_NOT_SCHEDULED":
				return "resumed";
			case "SUBSCRIPTION_NOT_ACTIVE":
				return "not-active";
			case "SUBSCRIPTION_PERIOD_ENDED":
				return "period-ended";
			default:
				throw new GesError("invalid", { cause: httpCause("POST", res) });
		}
	}

	async getChangePeriodPaymentInfo(
		seatsCount?: number,
		signal?: AbortSignal,
	): Promise<GesCloudChangePeriodPaymentInfo> {
		const query = seatsCount === undefined ? "" : `?${new URLSearchParams({ seatsCount: String(seatsCount) })}`;
		const res = await requestGes("GET", () =>
			this._fetch(
				`${this._gesCloudUrl}/enterprise-cloud/organization/billing/subscription/change-period/info${query}`,
				{ credentials: "include", signal },
			),
		);

		return res.json();
	}

	async changeBillingPeriod(
		idempotenceKey: string,
		payload: { totalSeatsCount?: number; returnUrl?: string; paymentChannel?: PaymentChannelCode },
	): Promise<ChangeBillingPeriodResult> {
		const res = await requestGes(
			"POST",
			() =>
				this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/subscription/change-period`, {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"Idempotence-Key": idempotenceKey,
					},
					body: JSON.stringify({
						totalSeatsCount: payload.totalSeatsCount,
						returnUrl: payload.returnUrl,
						paymentChannel: payload.paymentChannel,
					}),
					credentials: "include",
				}),
			[409],
		);
		if (res.status === 409) throw await toBillingChangeConflict(res);

		return res.json();
	}

	async getPaymentMethods(): Promise<GesCloudPaymentMethod[]> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/payment-methods`, {
				credentials: "include",
			}),
		);

		const data: { paymentMethods: GesCloudPaymentMethod[] } = await res.json();
		return data.paymentMethods;
	}

	async bindPaymentMethod(idempotenceKey: string, payload: { returnUrl: string }): Promise<BindPaymentMethodResult> {
		const res = await requestGes("POST", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/payment-methods/binding/start`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"Idempotence-Key": idempotenceKey,
				},
				body: JSON.stringify({ returnUrl: payload.returnUrl }),
				credentials: "include",
			}),
		);

		return res.json();
	}

	async setDefaultPaymentMethod(id: string): Promise<void> {
		await requestGes("POST", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/payment-methods/set-default`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ id }),
				credentials: "include",
			}),
		);
	}

	async deletePaymentMethods(idList: string[]): Promise<void> {
		await requestGes("POST", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/payment-methods/delete`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ idList }),
				credentials: "include",
			}),
		);
	}

	async getPaymentMethodBindingStatus(): Promise<PaymentMethodBindingStatus> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/payment-methods/binding/status`, {
				credentials: "include",
			}),
		);

		const data: { status: PaymentMethodBindingStatus } = await res.json();
		return data.status;
	}

	async getRecoverPaymentInfo(): Promise<GesCloudRecoverPaymentInfo> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/recover/info`, {
				credentials: "include",
			}),
		);

		return res.json();
	}

	async recoverFromSuspended(
		idempotenceKey: string,
		payload: { returnUrl?: string; paymentChannel?: PaymentChannelCode },
	): Promise<RecoverFromSuspendedResult> {
		const res = await requestGes("POST", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/billing/recover`, {
				method: "POST",
				headers: { "Content-Type": "application/json", "Idempotence-Key": idempotenceKey },
				body: JSON.stringify({ returnUrl: payload.returnUrl, paymentChannel: payload.paymentChannel }),
				credentials: "include",
			}),
		);

		return res.json();
	}

	async createToken(payload: { name: string; expiresAt: string }): Promise<string> {
		const res = await requestGes("POST", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/access-tokens/create`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(payload),
				credentials: "include",
			}),
		);

		const data: { token: string } = await res.json();
		return data.token;
	}

	async getTokens(): Promise<AccessTokenItem[]> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/access-tokens/get`, {
				credentials: "include",
			}),
		);

		const data: { tokens: AccessTokenItem[] } = await res.json();
		return data.tokens;
	}

	async revokeToken(id: number): Promise<void> {
		await requestGes("POST", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/access-tokens/revoke`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ id }),
				credentials: "include",
			}),
		);
	}

	async excludeMembers(emails: string[]): Promise<void> {
		await requestGes("POST", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/members/exclude`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ emails }),
				credentials: "include",
			}),
		);
	}

	async getUser(): Promise<GesCloudUserWithPermissions | null> {
		const res = await requestGes(
			"GET",
			() => this._fetch(`${this._gesCloudUrl}/enterprise-cloud/sso/get-user`, { credentials: "include" }),
			[401, 404],
		);
		if (res.status === 401 || res.status === 404) return null;

		const data = (await res.json()) as {
			info: UserInfo;
			workspacePermissions: string[];
			catalogsPermissions?: {
				resourceId: string;
				permissions: string[];
				props: { branches?: string[]; mainBranch: string; mainBranchProtected: boolean };
			}[];
		};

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

	/** Returns the failure too, like `EnterpriseApi`, so the caller's dialog can show the response. */
	async getUserSettings(): Promise<{ data?: UserSettings; cause?: Error }> {
		if (!this._gesCloudUrl) return {};

		const res = await this._fetch(`${this._gesCloudUrl}/enterprise-cloud/sso/get-user-settings`, {
			credentials: "include",
		});
		if (!res.ok || res.status !== 200) return { cause: httpCause("GET", res) };

		return { data: await res.json() };
	}

	widgetContentUrl(id: string, hash: string, name?: string): string {
		const query = new URLSearchParams({ id, hash, ...(name === undefined ? {} : { name }) });
		return `${this._gesCloudUrl}/enterprise-cloud/workspace/widget?${query}`;
	}

	async getWidgetContent(
		id: string,
		hash: string,
		signal?: AbortSignal,
	): Promise<
		| ({ type: "content"; hash: string; resourceNames: string[] } & WidgetDocument)
		| { id: string; type: "html"; hash: string; html: string }
	> {
		const res = await requestGes(
			"GET",
			() => this._fetch(this.widgetContentUrl(id, hash), { credentials: "include", signal }),
			[503],
		);
		if (!res.ok) throw new GesError(await gesErrorCodeByResponse(res));
		const payload = await res.json();
		if (payload?.id !== id || payload.hash !== hash) throw new GesError("malformed");
		if (payload.type === "html" && typeof payload.html === "string") return payload;
		const resourceNames = payload.resourceNames;
		if (
			payload.type === "content" &&
			Array.isArray(resourceNames) &&
			resourceNames.every(isWidgetResourceName) &&
			validWidgetDocument(payload)
		)
			return { id, hash, type: "content", markdown: payload.markdown, resources: {}, resourceNames };
		throw new GesError("malformed");
	}

	async getWidgetResource(id: string, hash: string, name: string, signal?: AbortSignal): Promise<Buffer> {
		const res = await requestGes(
			"GET",
			() => this._fetch(this.widgetContentUrl(id, hash, name), { credentials: "include", signal }),
			[503],
		);
		if (!res.ok) throw new GesError(await gesErrorCodeByResponse(res));
		return Buffer.from(await res.arrayBuffer());
	}

	/**
	 * Sends the layout with the content of the given own widgets, the ones changed since the last sync; GES Cloud
	 * keeps its stored content for every other own widget. Answers the content version of every own widget.
	 */
	async saveWorkspaceLayout(
		scope: HomeLayoutEditScope,
		items: WorkspaceLayoutItem[],
		widgets: WidgetPayload[],
	): Promise<Record<string, string>> {
		const path = scope === "global" ? "layout/set" : "layout/personal/set";
		const res = await this._fetch(`${this._gesCloudUrl}/enterprise-cloud/workspace/${path}`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ items: withoutHtmlContent(items), widgets }),
			credentials: "include",
		});

		if (!res.ok) throw new GesError(await gesErrorCodeByResponse(res));
		const hashes: unknown = (await res.json().catch(() => null))?.hashes;
		if (
			!hashes ||
			typeof hashes !== "object" ||
			Array.isArray(hashes) ||
			!Object.entries(hashes).every(([id, hash]) => isWidgetId(id) && isWidgetHash(hash))
		)
			throw new GesError("malformed");
		return hashes as Record<string, string>;
	}

	async sendAnalyticsEvents(events: GesCloudTrackedAnalyticsEvent[]): Promise<void> {
		await requestGes("POST", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/ui/state`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ events }),
				credentials: "include",
				keepalive: true,
			}),
		);
	}

	async getUserOrganizations(): Promise<OrganizationListItem[]> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/user/organizations`, {
				credentials: "include",
			}),
		);

		const data: GetUserOrganizationsResponse = await res.json();
		return data.organizations;
	}

	async createOrganization(name: string): Promise<CreateOrganizationResponse> {
		const res = await requestGes(
			"POST",
			() =>
				this._fetch(`${this._gesCloudUrl}/enterprise-cloud/user/organizations/create`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ name }),
					credentials: "include",
				}),
			[403],
		);
		if (res.status === 403) {
			const body = (await res.json().catch(() => null)) as { reason?: string; limit?: unknown } | null;
			if (body?.reason === "OwnedOrganizationsLimitExceeded") {
				const limit = typeof body.limit === "number" ? body.limit : undefined;
				throw new OwnedOrganizationsLimitError(limit, { cause: httpCause("POST", res) });
			}
			throw new GesError(gesErrorCodeByStatus(res.status), { cause: httpCause("POST", res) });
		}
		return res.json() as Promise<CreateOrganizationResponse>;
	}

	async getOrganization(): Promise<Organization> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/get`, {
				credentials: "include",
			}),
		);

		const data: GetOrganizationResponse = await res.json();
		return data.organization;
	}

	async updateOrganization(name: string): Promise<void> {
		await requestGes("PUT", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/edit`, {
				method: "PUT",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ organization: { name } }),
				credentials: "include",
			}),
		);
	}

	async deleteOrganization(): Promise<DeleteOrganizationResponse> {
		const res = await requestGes(
			"POST",
			() =>
				this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/delete`, {
					method: "POST",
					credentials: "include",
				}),
			[409],
		);
		if (res.status === 409)
			throw new GesError(await gesErrorCodeByResponse(res), { cause: httpCause("POST", res) });
		return res.json() as Promise<DeleteOrganizationResponse>;
	}

	async updateMember(payload: {
		target: MemberTarget;
		role?: GesCloudInviteWorkspaceRole;
		setAdmin?: boolean;
		aiAgentAccess?: boolean;
		resources?: ResourcesSettings[];
	}): Promise<void> {
		const res = await this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/members/update`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify(payload),
			credentials: "include",
		});

		if (!res.ok) throw new GesError(await gesErrorCodeByResponse(res));
	}

	async getMembersAiAgentAccess(): Promise<GesCloudMemberAiAgentAccess[]> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/members/ai-agent-access/get`, {
				credentials: "include",
			}),
		);

		const data: GetMembersAiAgentAccessResponse = await res.json();
		return data.members;
	}

	async setMemberAiAgentAccess(email: string, aiAgentAccess: boolean): Promise<void> {
		await requestGes("POST", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/members/ai-agent-access/set`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ email, aiAgentAccess }),
				credentials: "include",
			}),
		);
	}

	async initStorage(resourceId: string) {
		try {
			const res = await this._fetch(`${this._gesCloudUrl}/enterprise-cloud/config/init-repo`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ resourceId }),
				credentials: "include",
			});
			if (res.status === 403)
				throw new DefaultError(t("enterprise.init-repo.forbidden"), httpCause("POST", res), {
					titleTemplate: { key: "enterprise.init-repo.forbidden-title", values: {} },
				});
			if (res.status === 409) throw new RepositoryAlreadyExistsError(httpCause("POST", res));
			if (await isGitMaintenance(res)) throw gitMaintenanceError("POST", res);

			return res.ok;
		} catch (e) {
			if (e instanceof DefaultError) throw e;
			throw new DefaultError(t("enterprise.init-repo.error"), e, {
				showCause: true,
				titleTemplate: { key: "enterprise.init-repo.error-title", values: {} },
			});
		}
	}

	async getRepositoryData(): Promise<Partial<Settings>> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/repositories/get`, {
				credentials: "include",
			}),
		);

		const data: Partial<Settings> = await res.json();
		return data;
	}

	async getRepositoryResource(resourceId: string): Promise<ResourcesSettings> {
		const res = await requestGes("GET", () =>
			this._fetch(
				`${this._gesCloudUrl}/enterprise-cloud/organization/repositories/getOne?resourceId=${encodeURIComponent(resourceId)}`,
				{ credentials: "include" },
			),
		);

		return res.json();
	}

	async getGitResources(): Promise<string[]> {
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/repositories/available`, {
				credentials: "include",
			}),
		);

		const data = await res.json();
		return data.allGitResources;
	}

	async saveGitResource(resource: ResourcesSettings): Promise<void> {
		const res = await this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/repositories/save`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ resource }),
			credentials: "include",
		});

		if (!res.ok) throw new GesError(await gesErrorCodeByResponse(res));
	}

	async deleteGitResources(resourceIds: string[]): Promise<void> {
		const res = await requestGes(
			"POST",
			() =>
				this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/repositories/delete`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ resourceIds }),
					credentials: "include",
				}),
			[403],
		);
		if (res.status === 403) throw new DefaultError(t("enterprise.delete-resource.forbidden"));
	}

	async searchGitBranches(resourceId: string, search: string, signal?: AbortSignal): Promise<string[]> {
		const params = new URLSearchParams({ resourceId, search });
		const res = await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/organization/repositories/branches?${params}`, {
				credentials: "include",
				signal,
			}),
		);

		const data = await res.json();
		return data.branches;
	}

	async setInitDesktopData(oneTimeCode: string): Promise<GesCloudDesktopData> {
		const res = await requestGes("GET", () =>
			this._fetch(
				`${this._gesCloudUrl}/enterprise-cloud/sso/token?oneTimeCode=${encodeURIComponent(oneTimeCode)}`,
				{ credentials: "include" },
			),
		);

		return (await res.json()) as GesCloudDesktopData;
	}

	async sendEmailCode(email: string): Promise<GesCloudSendEmailCodeResult> {
		const res = await requestGes(
			"POST",
			() =>
				this._fetch(`${this._gesCloudUrl}/enterprise-cloud/sso/email/send`, {
					method: "POST",
					credentials: "include",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ email }),
					signal: AbortSignal.timeout(EMAIL_CODE_REQUEST_TIMEOUT_MS),
				}),
			[400, 429],
		);

		if (res.status === 400) return { resultType: "rejected", reason: "invalidEmail" };
		if (res.status === 429) {
			const { scope, retryAfterSeconds }: { scope: GesCloudEmailCodeLimitScope; retryAfterSeconds: number } =
				await res.json();
			return { resultType: "rejected", reason: EMAIL_CODE_THROTTLE_REASONS[scope], retryAfterSeconds };
		}

		const {
			codeLength,
			scope,
			retryAfterSeconds,
		}: { codeLength: number; scope: GesCloudEmailCodeLimitScope; retryAfterSeconds: number } = await res.json();
		return {
			resultType: "sent",
			codeLength,
			throttleReason: EMAIL_CODE_THROTTLE_REASONS[scope],
			retryAfterSeconds,
		};
	}

	async verifyEmailCode(
		params: GesCloudVerifyEmailCodeWebParams,
	): Promise<{ resultType: "verified"; redirectUrl: string } | GesCloudEmailCodeRejection>;
	async verifyEmailCode(
		params: GesCloudVerifyEmailCodeDesktopParams,
	): Promise<{ resultType: "verified"; oneTimeCode: string } | GesCloudEmailCodeRejection>;
	async verifyEmailCode(
		params: GesCloudVerifyEmailCodeWebParams | GesCloudVerifyEmailCodeDesktopParams,
	): Promise<
		| { resultType: "verified"; redirectUrl: string }
		| { resultType: "verified"; oneTimeCode: string }
		| GesCloudEmailCodeRejection
	> {
		const res = await requestGes(
			"POST",
			() =>
				this._fetch(`${this._gesCloudUrl}/enterprise-cloud/sso/email/verify`, {
					method: "POST",
					credentials: "include",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(params),
					signal: AbortSignal.timeout(EMAIL_CODE_REQUEST_TIMEOUT_MS),
				}),
			[401, 503],
		);
		if (res.status === 401) return this._toEmailCodeRejection(await res.json());
		if (await isGitMaintenance(res)) return { resultType: "rejected", reason: "gitMaintenance" };
		if (res.status === 503) throw new GesError("unavailable", { cause: httpCause("POST", res) });

		return { resultType: "verified", ...(await res.json()) };
	}

	async createDesktopHandoff(organizationId: string): Promise<GesCloudDesktopHandoff> {
		const res = await requestGes(
			"POST",
			() =>
				this._fetch(`${this._gesCloudUrl}/enterprise-cloud/sso/handoff`, {
					method: "POST",
					credentials: "include",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ organizationId }),
				}),
			[401, 403],
		);
		if (res.status === 401) throw new GesCloudHandoffRefusal("unauthorized");
		if (res.status === 403) throw new GesCloudHandoffRefusal("forbidden");

		return (await res.json()) as GesCloudDesktopHandoff;
	}

	async desktopLogout(): Promise<void> {
		await requestGes("GET", () =>
			this._fetch(`${this._gesCloudUrl}/enterprise-cloud/desktop/sso/logout`, {
				credentials: "include",
			}),
		);
	}

	getLogoutUrl(): string {
		return `${this._gesCloudUrl}/enterprise-cloud/sso/logout`;
	}

	private _fetch(url: string, options?: RequestInit, httpOptions?: HttpFetchOptions): Promise<Response> {
		// Bodies and query strings carry emails, codes and requisites — only method, path and status are logged.
		return traced("ges-cloud-request", { level: Level.Important, omitArgs: true, omitResult: true }, async () => {
			span()?.setAttributes({ method: options?.method ?? "GET", path: new URL(url).pathname });
			const res =
				this._fetchMode === "desktop"
					? await resolveModule("httpFetch")(url, options, httpOptions)
					: await fetch(url, options);
			span()?.setAttribute("status", res.status);
			return res;
		});
	}

	private _toEmailCodeRejection(response: EmailCodeRejectionResponse): GesCloudEmailCodeRejection {
		return response.reason === "invalid"
			? { resultType: "rejected", reason: "invalidCode", attemptsLeft: response.attemptsLeft }
			: { resultType: "rejected", reason: "codeExpired" };
	}

	private _getInvoiceFileName(contentDisposition: string | null, invoiceId: string): string {
		const fileName = contentDisposition?.match(/filename="([^"]+)"/)?.[1];
		return fileName ?? `invoice-${invoiceId}.pdf`;
	}
}
