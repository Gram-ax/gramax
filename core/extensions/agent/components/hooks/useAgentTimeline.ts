import { refreshAgentAvailabilityOnErrors } from "@ext/agent/components/utils/agentErrorAvailability";
import type { AgentTimelineEntry } from "@ext/agent/components/utils/agentTimeline";
import {
	dismissAgentErrors,
	hasAgentResponseEvent,
	reduceTimeline,
} from "@ext/agent/components/utils/agentTimelineReducer";
import type { AgentErrorType } from "@ext/agent/core/agentError";
import type { AgentEvent } from "@ext/agent/core/events";
import { useCallback, useState } from "react";
import type { AgentErrorRetryWith } from "../types/chat";

export const useAgentTimeline = () => {
	const [timeline, setTimeline] = useState<AgentTimelineEntry[]>([]);
	const [awaitingAgentEvent, setAwaitingAgentEvent] = useState(false);

	const applyEvents = useCallback((incoming: AgentEvent[]) => {
		if (!incoming.length) return;
		if (hasAgentResponseEvent(incoming)) setAwaitingAgentEvent(false);
		setTimeline((prev) => reduceTimeline(prev, incoming));
		refreshAgentAvailabilityOnErrors(incoming);
	}, []);

	const replaceEvents = useCallback((incoming: AgentEvent[]) => {
		if (hasAgentResponseEvent(incoming)) setAwaitingAgentEvent(false);
		setTimeline(reduceTimeline([], incoming));
	}, []);

	const appendError = useCallback((errorType: AgentErrorType, retryWith: AgentErrorRetryWith) => {
		setTimeline((prev) => [...prev, { kind: "error", ts: Date.now(), errorType, retryWith }]);
	}, []);

	const dismissErrors = useCallback(() => setTimeline(dismissAgentErrors), []);

	const reset = useCallback(() => {
		setTimeline([]);
		setAwaitingAgentEvent(false);
	}, []);

	return {
		timeline,
		awaitingAgentEvent,
		setAwaitingAgentEvent,
		applyEvents,
		replaceEvents,
		appendError,
		dismissErrors,
		reset,
	};
};
