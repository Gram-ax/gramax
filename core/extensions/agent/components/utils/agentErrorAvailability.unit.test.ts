import { AgentErrorType } from "@ext/agent/core/agentError";
import type { AgentEvent } from "@ext/agent/core/events";
import { setAgentChatHealthcheck, useAgentChatHealthcheckStore } from "../store/AgentChatHealthcheckStore";
import { refreshAgentAvailabilityOnErrors } from "./agentErrorAvailability";

const errorEvent = (errorType: AgentErrorType): AgentEvent => ({
	type: "error",
	turnId: "turn",
	ts: 1,
	message: "m",
	errorType,
});

const healthcheck = () => useAgentChatHealthcheckStore.getState().state;

beforeEach(() => {
	setAgentChatHealthcheck({ status: "available", target: "enterprise-cloud", models: [] });
});

describe("refreshAgentAvailabilityOnErrors", () => {
	test.each([
		[AgentErrorType.AccessDenied, "access_denied"],
		[AgentErrorType.AccessRestricted, "access_restricted"],
		[AgentErrorType.BalanceEmpty, "balance_empty"],
	])("marks the agent unavailable after %s", (errorType, reason) => {
		refreshAgentAvailabilityOnErrors([errorEvent(errorType)]);

		expect(healthcheck()).toEqual({ status: "unavailable", target: "enterprise-cloud", reason });
	});

	test("keeps the agent available after any other error", () => {
		refreshAgentAvailabilityOnErrors([errorEvent(AgentErrorType.NetworkError)]);

		expect(healthcheck().status).toBe("available");
	});
});
