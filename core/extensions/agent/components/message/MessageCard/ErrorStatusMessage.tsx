import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useAgentSignIn } from "@ext/agent/components/hooks/useAgentSignIn";
import { useRetryCountdown } from "@ext/agent/components/hooks/useRetryCountdown";
import { type AgentErrorAction, AgentErrorAlert } from "@ext/agent/components/message/AgentErrorAlert";
import { useChatErrorRetry } from "@ext/agent/components/store/ChatStore";
import type { AgentErrorRetryWith } from "@ext/agent/components/types/chat";
import {
	getAgentErrorRetryLabel,
	getAgentErrorStatus,
	getAgentErrorText,
} from "@ext/agent/components/utils/agentErrorMessages";
import { AgentErrorType } from "@ext/agent/core/agentError";
import t from "@ext/localization/locale/translate";
import type { Ref } from "react";

export interface ErrorStatusMessageProps {
	errorType?: AgentErrorType;
	messageId: string;
	retryWith: AgentErrorRetryWith;
	statusText?: string;
	ts: number;
	responseRef?: Ref<HTMLDivElement>;
}

const RATE_LIMIT_COOLDOWN_SECONDS = 60;

const useErrorAction = (
	errorType: AgentErrorType,
	messageId: string,
	retryWith: AgentErrorRetryWith,
	ts: number,
	isGesCloud: boolean,
): AgentErrorAction | undefined => {
	const onRetry = useChatErrorRetry(messageId, isGesCloud);
	const signIn = useAgentSignIn(isGesCloud);
	const cooldown = useRetryCountdown(errorType === AgentErrorType.RateLimited ? RATE_LIMIT_COOLDOWN_SECONDS : 0, ts);

	if (errorType === AgentErrorType.SessionExpired)
		return { label: t("agent.error.sign-in"), onClick: () => void signIn() };
	if (onRetry && cooldown > 0)
		return {
			label: t("agent.error.retry-in").replace("{{seconds}}", String(cooldown)),
			onClick: () => {},
			disabled: true,
		};
	if (onRetry) return { label: getAgentErrorRetryLabel(errorType), onClick: () => onRetry(retryWith) };
};

export const ErrorStatusMessage = ({
	errorType = AgentErrorType.Unexpected,
	messageId,
	retryWith,
	statusText,
	ts,
	responseRef,
}: ErrorStatusMessageProps) => {
	const { enabled, url: gesCloudUrl } = PageDataContextService.value.conf.enterpriseCloud;
	const isGesCloud = !!(enabled && gesCloudUrl);
	const action = useErrorAction(errorType, messageId, retryWith, ts, isGesCloud);

	return (
		<div className="w-full min-w-0" ref={responseRef}>
			<AgentErrorAlert
				action={action}
				details={errorType === AgentErrorType.Unexpected ? statusText : undefined}
				status={getAgentErrorStatus(errorType, isGesCloud)}
				text={getAgentErrorText(errorType, isGesCloud)}
			/>
		</div>
	);
};
