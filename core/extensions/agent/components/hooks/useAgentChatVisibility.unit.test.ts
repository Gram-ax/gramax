import {
	type AgentChatHealthcheckStatus,
	setAgentChatHealthcheck,
} from "@ext/agent/components/store/AgentChatHealthcheckStore";
import { act, renderHook } from "@testing-library/react";
import { useAgentChatVisibility } from "./useAgentChatVisibility";

type Conf = {
	enterprise?: { gesUrl?: string };
	enterpriseCloud?: { url?: string; enabled?: boolean };
};

let mockPlatform = { isWeb: true, isTauri: false };
let mockConf: Conf = {};
let mockEnvironment = "web";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => mockEnvironment,
}));

jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => mockPlatform,
}));

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		get value() {
			return { conf: mockConf };
		},
	},
}));

const gesAgent = (status: AgentChatHealthcheckStatus) => setAgentChatHealthcheck({ status, target: "enterprise" });

const showToggle = () => renderHook(() => useAgentChatVisibility()).result.current.showToggle;

describe("useAgentChatVisibility", () => {
	beforeEach(() => {
		mockPlatform = { isWeb: true, isTauri: false };
		mockConf = {};
		mockEnvironment = "web";
		setAgentChatHealthcheck({ status: "idle" });
		window.localStorage.clear();
	});

	test("shows the toggle in GES Cloud", () => {
		mockConf = { enterpriseCloud: { url: "https://cloud", enabled: true } };

		expect(showToggle()).toBe(true);
	});

	test("hides the toggle when the cloud session is disabled", () => {
		mockConf = { enterpriseCloud: { url: "https://cloud", enabled: false } };

		expect(showToggle()).toBe(false);
	});

	test("hides the toggle when the cloud url is missing", () => {
		mockConf = { enterpriseCloud: { enabled: true } };

		expect(showToggle()).toBe(false);
	});

	test.each<AgentChatHealthcheckStatus>(["idle", "checking", "unavailable"])(
		"hides the toggle in GES while its agent healthcheck is %s",
		(status) => {
			mockConf = { enterprise: { gesUrl: "https://ges" } };
			gesAgent(status);

			expect(showToggle()).toBe(false);
		},
	);

	test("shows the toggle in GES once its agent healthcheck passes", () => {
		mockConf = { enterprise: { gesUrl: "https://ges" } };
		gesAgent("available");

		expect(showToggle()).toBe(true);
	});

	test("hides the toggle in GES once the agent is turned off there", () => {
		mockConf = { enterprise: { gesUrl: "https://ges" } };
		gesAgent("available");
		const { result } = renderHook(() => useAgentChatVisibility());

		act(() => gesAgent("unavailable"));

		expect(result.current.showToggle).toBe(false);
	});

	test("hides the toggle outside GES and the cloud", () => {
		gesAgent("available");

		expect(showToggle()).toBe(false);
	});

	test("hides the toggle where there is no editor", () => {
		mockPlatform = { isWeb: false, isTauri: false };
		mockConf = { enterpriseCloud: { url: "https://cloud", enabled: true } };

		expect(showToggle()).toBe(false);
	});

	test("keeps the Docportal toggle visible during a recheck and an outage", () => {
		mockEnvironment = "docportal";
		mockConf = { enterprise: { gesUrl: "https://ges" } };
		const { result } = renderHook(() => useAgentChatVisibility());
		expect(result.current.showToggle).toBe(false);

		act(() => setAgentChatHealthcheck({ status: "checking", target: "docportal", docportalEnabled: true }));
		expect(result.current.showToggle).toBe(true);

		act(() => setAgentChatHealthcheck({ status: "unavailable", target: "docportal", docportalEnabled: true }));
		expect(result.current.showToggle).toBe(true);
	});

	test("keeps the close button visible until the Docportal panel closes after access is lost", () => {
		mockEnvironment = "docportal";
		mockConf = { enterprise: { gesUrl: "https://ges" } };
		setAgentChatHealthcheck({ status: "unavailable", target: "docportal", docportalEnabled: false });
		const { result, rerender } = renderHook(({ open }) => useAgentChatVisibility(open), {
			initialProps: { open: true },
		});

		expect(result.current.showToggle).toBe(true);
		rerender({ open: false });
		expect(result.current.showToggle).toBe(false);
	});
});
