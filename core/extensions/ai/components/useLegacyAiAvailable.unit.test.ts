import {
	type AgentChatHealthcheckStatus,
	setAgentChatHealthcheck,
} from "@ext/agent/components/store/AgentChatHealthcheckStore";
import { renderHook } from "@testing-library/react";
import { useLegacyAiAvailable } from "./useLegacyAiAvailable";

let mockConf: { ai?: { enabled: boolean }; enterprise?: { gesUrl?: string } };
let mockAgentAvailable = false;

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: {
		get value() {
			return { conf: mockConf };
		},
	},
}));

jest.mock("@ext/agent/components/hooks/useAgentChatVisibility", () => ({
	useAgentChatVisibility: () => ({ showToggle: mockAgentAvailable, showBrowserReveal: false }),
}));

const legacyAiAvailable = () => renderHook(() => useLegacyAiAvailable()).result.current;

describe("useLegacyAiAvailable", () => {
	beforeEach(() => {
		mockConf = { ai: { enabled: true } };
		mockAgentAvailable = false;
		setAgentChatHealthcheck({ status: "idle" });
	});

	test.each<AgentChatHealthcheckStatus>(["idle", "checking"])(
		"hides legacy AI in GES while the agent healthcheck is %s",
		(status) => {
			mockConf = { ai: { enabled: true }, enterprise: { gesUrl: "https://ges" } };
			setAgentChatHealthcheck({ status, target: "enterprise" });

			expect(legacyAiAvailable()).toBe(false);
		},
	);

	test("shows legacy AI in GES once the agent turns out unavailable", () => {
		mockConf = { ai: { enabled: true }, enterprise: { gesUrl: "https://ges" } };
		setAgentChatHealthcheck({ status: "unavailable", target: "enterprise" });

		expect(legacyAiAvailable()).toBe(true);
	});

	test("hides legacy AI when the agent is available", () => {
		mockAgentAvailable = true;

		expect(legacyAiAvailable()).toBe(false);
	});

	test("shows legacy AI outside GES without waiting for an agent healthcheck", () => {
		expect(legacyAiAvailable()).toBe(true);
	});

	test("hides legacy AI when AI is not enabled", () => {
		mockConf = { enterprise: { gesUrl: "https://ges" } };
		setAgentChatHealthcheck({ status: "unavailable", target: "enterprise" });

		expect(legacyAiAvailable()).toBe(false);
	});
});
