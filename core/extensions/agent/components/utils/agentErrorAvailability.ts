import { AgentErrorType } from "@ext/agent/core/agentError";
import type { AgentEvent } from "@ext/agent/core/events";
import {
	type AgentChatHealthcheckReason,
	setAgentChatHealthcheck,
	useAgentChatHealthcheckStore,
} from "../store/AgentChatHealthcheckStore";

const UNAVAILABLE_REASONS: Partial<Record<AgentErrorType, AgentChatHealthcheckReason>> = {
	[AgentErrorType.AccessDenied]: "access_denied",
	[AgentErrorType.AccessRestricted]: "access_restricted",
	[AgentErrorType.BalanceEmpty]: "balance_empty",
};

export const refreshAgentAvailabilityOnErrors = (events: AgentEvent[]) => {
	for (const event of events) {
		if (event.type !== "error") continue;
		const reason = UNAVAILABLE_REASONS[event.errorType];
		if (!reason) continue;
		const { target, docportalEnabled } = useAgentChatHealthcheckStore.getState().state;
		const next = { status: "unavailable" as const, target, reason };
		setAgentChatHealthcheck(
			target === "docportal"
				? { ...next, docportalEnabled: reason === "balance_empty" && docportalEnabled }
				: next,
		);
	}
};
