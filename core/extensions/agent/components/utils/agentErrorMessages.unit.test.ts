import t from "@ext/localization/locale/translate";
import { AgentErrorType } from "../../core/agentError";
import {
	AgentFileErrorType,
	getAgentErrorStatus,
	getAgentErrorText,
	getAgentFileErrorText,
	getAgentSessionErrorText,
	getAgentUnavailableStatus,
} from "./agentErrorMessages";

const looksTranslated = ({ title, description }: { title: string; description: string }) =>
	!title.startsWith("agent.") && !description.startsWith("agent.");

describe("getAgentErrorText", () => {
	test.each(Object.values(AgentErrorType))("has a title and a description for %s", (errorType) => {
		expect(looksTranslated(getAgentErrorText(errorType, false))).toBe(true);
		expect(looksTranslated(getAgentErrorText(errorType, true))).toBe(true);
	});

	test("does not send a GES Cloud user to an administrator when the AI service is down", () => {
		expect(getAgentErrorText(AgentErrorType.ServiceUnavailable, true)).not.toEqual(
			getAgentErrorText(AgentErrorType.ServiceUnavailable, false),
		);
	});
});

test.each([AgentErrorType.ServiceUnavailable, AgentErrorType.NetworkError, AgentErrorType.Unexpected])(
	"does not send a GES Cloud user to an administrator for %s",
	(errorType) => {
		expect(getAgentErrorText(errorType, true)).not.toEqual(getAgentErrorText(errorType, false));
	},
);

test("shows the availability text when AI is not configured", () => {
	expect(getAgentErrorText(AgentErrorType.AiNotConfigured, false).title).toBe(
		t("agent.availability-error.enterprise.title"),
	);
});

test.each([true, false])("shows one text whenever the AI agent does not answer, GES Cloud: %s", (isGesCloud) => {
	const network = getAgentErrorText(AgentErrorType.NetworkError, isGesCloud);
	for (const errorType of [
		AgentErrorType.ServiceUnavailable,
		AgentErrorType.EmptyResponse,
		AgentErrorType.SessionRestarted,
	]) {
		expect(getAgentErrorText(errorType, isGesCloud)).toEqual(network);
	}
});

test("shows the GES Cloud connection failure as the AI agent not answering", () => {
	expect(getAgentErrorText(AgentErrorType.UpstreamRejected, true)).toEqual(
		getAgentErrorText(AgentErrorType.NetworkError, true),
	);
});

test("shows a missing editor role in GES Cloud as no access", () => {
	expect(getAgentErrorText(AgentErrorType.Forbidden, true)).toEqual(
		getAgentErrorText(AgentErrorType.AccessDenied, true),
	);
});

test("shows restricted access as no access", () => {
	expect(getAgentErrorText(AgentErrorType.AccessRestricted, true)).toEqual(
		getAgentErrorText(AgentErrorType.AccessDenied, true),
	);
});

describe("getAgentErrorStatus", () => {
	test.each([
		AgentErrorType.Forbidden,
		AgentErrorType.AccessDenied,
		AgentErrorType.AccessRestricted,
		AgentErrorType.BalanceEmpty,
		AgentErrorType.MaxStepsExceeded,
		AgentErrorType.RateLimited,
		AgentErrorType.SessionExpired,
	])("shows %s as a warning", (errorType) => {
		expect(getAgentErrorStatus(errorType, false)).toBe("warning");
		expect(getAgentErrorStatus(errorType, true)).toBe("warning");
	});

	test("shows an empty GES provider account as a warning, and the GES Cloud model outage as an error", () => {
		expect(getAgentErrorStatus(AgentErrorType.BalanceExhausted, false)).toBe("warning");
		expect(getAgentErrorStatus(AgentErrorType.BalanceExhausted, true)).toBe("error");
	});

	test("colors the GES connection error like the unavailable banner, and the GES Cloud one as not answering", () => {
		expect(getAgentErrorStatus(AgentErrorType.AiNotConfigured, false)).toBe("warning");
		expect(getAgentErrorStatus(AgentErrorType.AiNotConfigured, true)).toBe("error");
	});

	test("shows a failed answer as an error", () => {
		expect(getAgentErrorStatus(AgentErrorType.NetworkError, false)).toBe("error");
	});
});

describe("getAgentUnavailableStatus", () => {
	test("shows GES Cloud not answering as an error", () => {
		expect(
			getAgentUnavailableStatus({ status: "unavailable", target: "enterprise-cloud", reason: "unavailable" }),
		).toBe("error");
		expect(getAgentUnavailableStatus({ status: "unavailable", target: "enterprise-cloud" })).toBe("error");
	});

	test.each(["balance_empty", "access_denied", "access_restricted"] as const)(
		"shows GES Cloud %s as a warning",
		(reason) => {
			expect(getAgentUnavailableStatus({ status: "unavailable", target: "enterprise-cloud", reason })).toBe(
				"warning",
			);
		},
	);

	test("shows unavailable GES as a warning", () => {
		expect(getAgentUnavailableStatus({ status: "unavailable", target: "enterprise" })).toBe("warning");
	});
});

describe("getAgentSessionErrorText", () => {
	test.each([true, false])(
		"shows an editor chat failure as an unexpected error, not a network one, GES Cloud: %s",
		(isGesCloud) => {
			expect(getAgentSessionErrorText(false, isGesCloud)).toEqual(
				getAgentErrorText(AgentErrorType.Unexpected, isGesCloud),
			);
		},
	);

	test("shows a DocPortal chat failure as the network error", () => {
		expect(getAgentSessionErrorText(true, false)).toEqual(getAgentErrorText(AgentErrorType.NetworkError, true));
	});
});

describe("getAgentFileErrorText", () => {
	test.each(Object.values(AgentFileErrorType))("has a text for %s", (errorType) => {
		expect(getAgentFileErrorText(errorType, 10).startsWith("agent.")).toBe(false);
	});

	test("substitutes the attachment limit", () => {
		expect(getAgentFileErrorText(AgentFileErrorType.TooMany, 7)).toContain("7");
	});
});
