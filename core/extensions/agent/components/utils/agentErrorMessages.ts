import t from "@ext/localization/locale/translate";
import { AgentErrorType } from "../../core/agentError";
import type { AgentChatHealthcheckState } from "../store/AgentChatHealthcheckStore";

export interface AgentErrorText {
	title: string;
	description: string;
}

export enum AgentFileErrorType {
	InvalidFormat = "invalid_format",
	TooMany = "too_many",
	UploadFailed = "upload_failed",
}

type CloudVariantErrorType = AgentErrorType.BalanceExhausted | AgentErrorType.Unexpected;

type AvailabilityErrorType =
	| AgentErrorType.AccessDenied
	| AgentErrorType.AccessRestricted
	| AgentErrorType.BalanceEmpty;

type ConnectionErrorType =
	| AgentErrorType.Unauthorized
	| AgentErrorType.AiNotConfigured
	| AgentErrorType.UpstreamRejected;

type NotRespondingErrorType =
	| AgentErrorType.ServiceUnavailable
	| AgentErrorType.NetworkError
	| AgentErrorType.EmptyResponse
	| AgentErrorType.SessionRestarted;

type FeedErrorType = Exclude<AgentErrorType, AvailabilityErrorType | ConnectionErrorType | NotRespondingErrorType>;

const feedErrorText = (errorType: FeedErrorType): AgentErrorText => ({
	title: t(`agent.error.${errorType}.title`),
	description: t(`agent.error.${errorType}.description`),
});

const cloudErrorText = (errorType: CloudVariantErrorType): AgentErrorText => ({
	title: t(`agent.error.${errorType}.enterprise-cloud.title`),
	description: t(`agent.error.${errorType}.enterprise-cloud.description`),
});

export const getNotRespondingText = (isGesCloud: boolean): AgentErrorText => ({
	title: t("agent.error.not-responding.title"),
	description: t(
		isGesCloud ? "agent.error.not-responding.description" : "agent.error.not-responding.description-with-admin",
	),
});

const AVAILABILITY_KEYS = {
	[AgentErrorType.AccessDenied]: "access-denied",
	[AgentErrorType.AccessRestricted]: "access-denied",
	[AgentErrorType.BalanceEmpty]: "balance-empty",
} as const;

const availabilityErrorText = (errorType: AvailabilityErrorType): AgentErrorText => {
	const key = AVAILABILITY_KEYS[errorType];
	return {
		title: t(`agent.availability-error.enterprise-cloud.${key}.title`),
		description: t(`agent.availability-error.enterprise-cloud.${key}.description`),
	};
};

const enterpriseUnavailableText = (): AgentErrorText => ({
	title: t("agent.availability-error.enterprise.title"),
	description: t("agent.availability-error.enterprise.description"),
});

const connectionErrorText = (isGesCloud: boolean): AgentErrorText =>
	isGesCloud ? getNotRespondingText(true) : enterpriseUnavailableText();

export const isConnectionError = (errorType: AgentErrorType): errorType is ConnectionErrorType =>
	errorType === AgentErrorType.Unauthorized ||
	errorType === AgentErrorType.AiNotConfigured ||
	errorType === AgentErrorType.UpstreamRejected;

const WARNING_ERROR_TYPES = new Set<AgentErrorType>([
	AgentErrorType.Forbidden,
	AgentErrorType.AccessDenied,
	AgentErrorType.AccessRestricted,
	AgentErrorType.BalanceEmpty,
	AgentErrorType.MaxStepsExceeded,
	AgentErrorType.RateLimited,
	AgentErrorType.SessionExpired,
]);

const isGesWarning = (errorType: AgentErrorType) =>
	isConnectionError(errorType) || errorType === AgentErrorType.BalanceExhausted;

export const getAgentErrorStatus = (errorType: AgentErrorType, isGesCloud: boolean): "error" | "warning" =>
	WARNING_ERROR_TYPES.has(errorType) || (!isGesCloud && isGesWarning(errorType)) ? "warning" : "error";

export const getAgentErrorRetryLabel = (errorType: AgentErrorType): string =>
	t(errorType === AgentErrorType.MaxStepsExceeded ? "agent.error.continue" : "agent.error.retry");

const isCloudNotResponding = ({ target, reason }: AgentChatHealthcheckState) =>
	target === "enterprise-cloud" &&
	reason !== "balance_empty" &&
	reason !== "access_denied" &&
	reason !== "access_restricted";

const isDocportalNotResponding = ({ target, docportalEnabled, reason }: AgentChatHealthcheckState) =>
	target === "docportal" && docportalEnabled !== false && !reason;

export const getAgentUnavailableStatus = (state: AgentChatHealthcheckState): "error" | "warning" =>
	isCloudNotResponding(state) || isDocportalNotResponding(state) ? "error" : "warning";

export const getAgentUnavailableText = (state: AgentChatHealthcheckState): AgentErrorText => {
	if (isCloudNotResponding(state)) return getNotRespondingText(true);
	if (isDocportalNotResponding(state)) return getNotRespondingText(false);
	if (state.target !== "enterprise-cloud") return enterpriseUnavailableText();
	if (state.reason === "balance_empty") return availabilityErrorText(AgentErrorType.BalanceEmpty);
	return availabilityErrorText(AgentErrorType.AccessDenied);
};

export const getAgentErrorText = (errorType: AgentErrorType, isGesCloud: boolean): AgentErrorText => {
	switch (errorType) {
		case AgentErrorType.Unauthorized:
		case AgentErrorType.AiNotConfigured:
		case AgentErrorType.UpstreamRejected:
			return connectionErrorText(isGesCloud);
		case AgentErrorType.AccessDenied:
		case AgentErrorType.AccessRestricted:
		case AgentErrorType.BalanceEmpty:
			return availabilityErrorText(errorType);
		case AgentErrorType.Forbidden:
			return isGesCloud ? availabilityErrorText(AgentErrorType.AccessDenied) : feedErrorText(errorType);
		case AgentErrorType.ServiceUnavailable:
		case AgentErrorType.NetworkError:
		case AgentErrorType.EmptyResponse:
		case AgentErrorType.SessionRestarted:
			return getNotRespondingText(isGesCloud);
		case AgentErrorType.BalanceExhausted:
		case AgentErrorType.Unexpected:
			return isGesCloud ? cloudErrorText(errorType) : feedErrorText(errorType);
		default:
			return feedErrorText(errorType);
	}
};

export const getAgentSessionErrorText = (isDocportal: boolean, isGesCloud: boolean): AgentErrorText =>
	isDocportal ? getNotRespondingText(true) : getAgentErrorText(AgentErrorType.Unexpected, isGesCloud);

export const getAgentFileErrorText = (errorType: AgentFileErrorType, maxFiles: number): string =>
	t(`agent.error.file.${errorType}`).replace("{{max}}", String(maxFiles));
