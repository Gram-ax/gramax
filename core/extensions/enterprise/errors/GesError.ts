import { isAbortError } from "@core/utils/isAbortError";
import httpCause from "@ext/errorHandlers/logic/httpCause";

export type GesErrorCode =
	| "not-configured"
	| "unauthorized"
	| "not-found"
	| "invalid"
	| "unavailable"
	| "offline"
	| "malformed"
	| "workspace-editor-required"
	| "group-already-exists"
	| "group-archive-refused"
	| "widget-storage-unavailable"
	| "workspace-layout-changed"
	| "catalog-access-conflict"
	| "config-storage-unavailable"
	| "owned-organizations-limit-exceeded"
	| "last-owned-organization"
	| "active-paid-subscription"
	| "legal-entity-organization"
	| "pending-payment-exists"
	| "save-outcome-unknown"
	| "unknown";

const WORKSPACE_EDITOR_REQUIRED_REASON = "EditorRoleRequiresWorkspaceEditor";
const GROUP_ALREADY_EXISTS_REASON = "GroupAlreadyExists";
const GROUP_ARCHIVE_REFUSED_REASON = "GroupArchiveRefused";
const CONFIG_STORAGE_UNAVAILABLE_REASON = "ConfigStorageUnavailable";
const WIDGET_STORAGE_UNAVAILABLE_REASON = "WidgetStorageUnavailable";
const MISSING_WIDGET_CONTENT_REASON = "MISSING_WIDGET_CONTENT";
const OWNED_ORGANIZATIONS_LIMIT_EXCEEDED_REASON = "OwnedOrganizationsLimitExceeded";
const LAST_OWNED_ORGANIZATION_REASON = "LAST_OWNED_ORGANIZATION";
const ACTIVE_PAID_SUBSCRIPTION_REASON = "ACTIVE_PAID_SUBSCRIPTION";
const LEGAL_ENTITY_ORGANIZATION_REASON = "LEGAL_ENTITY_ORGANIZATION";
const PENDING_PAYMENT_EXISTS_REASON = "PENDING_PAYMENT_EXISTS";

export class GesError extends Error {
	constructor(
		readonly code: GesErrorCode,
		options?: { cause?: unknown },
	) {
		super(`ges:${code}`, options);
		this.name = "GesError";
	}
}

export const gesErrorCodeByStatus = (status: number): GesErrorCode => {
	if (status === 401 || status === 403) return "unauthorized";
	if (status === 404) return "not-found";
	if (status >= 500) return "unavailable";
	if (status >= 400) return "invalid";
	return "unavailable";
};

export const gesErrorCodeByResponse = async (res: Response): Promise<GesErrorCode> => {
	if (res.status === 400 || res.status === 403 || res.status === 409 || res.status === 503) {
		const body = (await res.json().catch(() => null)) as { reason?: string } | null;
		if (res.status === 403 && body?.reason === OWNED_ORGANIZATIONS_LIMIT_EXCEEDED_REASON)
			return "owned-organizations-limit-exceeded";
		if (res.status === 409 && body?.reason === "CatalogConfigConflict") return "catalog-access-conflict";
		if (res.status === 409 && body?.reason === GROUP_ALREADY_EXISTS_REASON) return "group-already-exists";
		if (res.status === 409 && body?.reason === LAST_OWNED_ORGANIZATION_REASON) return "last-owned-organization";
		if (res.status === 409 && body?.reason === ACTIVE_PAID_SUBSCRIPTION_REASON) return "active-paid-subscription";
		if (res.status === 409 && body?.reason === LEGAL_ENTITY_ORGANIZATION_REASON) return "legal-entity-organization";
		if (res.status === 409 && body?.reason === PENDING_PAYMENT_EXISTS_REASON) return "pending-payment-exists";
		if (res.status === 400 && body?.reason === WORKSPACE_EDITOR_REQUIRED_REASON) return "workspace-editor-required";
		if (res.status === 400 && body?.reason === GROUP_ARCHIVE_REFUSED_REASON) return "group-archive-refused";
		if (res.status === 400 && body?.reason === MISSING_WIDGET_CONTENT_REASON) return "workspace-layout-changed";
		if (res.status === 503 && body?.reason === WIDGET_STORAGE_UNAVAILABLE_REASON)
			return "widget-storage-unavailable";
		if (res.status === 503 && body?.reason === CONFIG_STORAGE_UNAVAILABLE_REASON)
			return "config-storage-unavailable";
	}
	return gesErrorCodeByStatus(res.status);
};

/**
 * Sends the request and turns a lost connection or a failed status into a `GesError`.
 * `handledStatuses` come back as a response: the caller gives them a meaning of its own.
 */
export const requestGes = async (
	method: "GET" | "POST" | "PUT",
	send: () => Promise<Response>,
	handledStatuses: readonly number[] = [],
): Promise<Response> => {
	let res: Response;
	try {
		res = await send();
	} catch (e) {
		if (isAbortError(e)) throw e;
		throw new GesError("offline", { cause: e });
	}
	if (!res.ok && !handledStatuses.includes(res.status))
		throw new GesError(gesErrorCodeByStatus(res.status), { cause: httpCause(method, res) });
	return res;
};

export const toGesErrorCode = (error: unknown): GesErrorCode => (error instanceof GesError ? error.code : "unknown");
