import { setAgentChatHealthcheck } from "@ext/agent/components/store/AgentChatHealthcheckStore";
import { act, renderHook } from "@testing-library/react";
import useEnterpriseAgentHealthcheckRefresh from "./useEnterpriseAgentHealthcheckRefresh";

const REFRESH_INTERVAL = 60 * 1000;

let mockPlatform = { isWeb: true, isTauri: false };
let mockConf: { enterprise: { gesUrl?: string; refreshInterval?: number } };
let mockSourceDatas: { domain: string; token: string }[];
const mockRunHealthcheck = jest.fn();

jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => mockPlatform,
}));

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: {
		get value() {
			return { conf: mockConf };
		},
	},
}));

jest.mock("@core-ui/ContextServices/SourceDataService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: {
		get value() {
			return mockSourceDatas;
		},
	},
}));

jest.mock("@ext/agent/components/hooks/useAgentChatHealthcheckRunner", () => ({
	useRunAgentChatHealthcheck: () => ({ runHealthcheck: mockRunHealthcheck }),
}));

const setVisibility = (state: DocumentVisibilityState) => {
	Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
	document.dispatchEvent(new Event("visibilitychange"));
};

const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));

describe("useEnterpriseAgentHealthcheckRefresh", () => {
	beforeEach(() => {
		jest.useFakeTimers();
		mockPlatform = { isWeb: true, isTauri: false };
		mockConf = { enterprise: { gesUrl: "https://ges.example", refreshInterval: REFRESH_INTERVAL } };
		mockSourceDatas = [{ domain: "ges.example", token: "test-token" }];
		mockRunHealthcheck.mockReset();
		setAgentChatHealthcheck({ status: "idle" });
	});

	afterEach(() => {
		setVisibility("visible");
		jest.useRealTimers();
	});

	test("checks the GES agent once the page opens and again every refresh interval", () => {
		renderHook(() => useEnterpriseAgentHealthcheckRefresh());
		expect(mockRunHealthcheck).toHaveBeenCalledTimes(1);
		expect(mockRunHealthcheck).toHaveBeenCalledWith("enterprise");

		wait(REFRESH_INTERVAL);

		expect(mockRunHealthcheck).toHaveBeenCalledTimes(2);
	});

	test("waits for the GES token before starting the healthcheck", () => {
		mockSourceDatas = [];
		const { rerender } = renderHook(() => useEnterpriseAgentHealthcheckRefresh());
		expect(mockRunHealthcheck).not.toHaveBeenCalled();

		mockSourceDatas = [{ domain: "ges.example", token: "test-token" }];
		rerender();
		expect(mockRunHealthcheck).toHaveBeenCalledTimes(1);
	});

	test("does not check while the tab is hidden and checks once the user comes back after the interval", () => {
		renderHook(() => useEnterpriseAgentHealthcheckRefresh());

		act(() => setVisibility("hidden"));
		wait(REFRESH_INTERVAL * 3);
		expect(mockRunHealthcheck).toHaveBeenCalledTimes(1);

		act(() => setVisibility("visible"));
		expect(mockRunHealthcheck).toHaveBeenCalledTimes(2);
	});

	test("does not check again when the user comes back within the interval", () => {
		renderHook(() => useEnterpriseAgentHealthcheckRefresh());

		act(() => setVisibility("hidden"));
		wait(REFRESH_INTERVAL / 2);
		act(() => setVisibility("visible"));

		expect(mockRunHealthcheck).toHaveBeenCalledTimes(1);
	});

	test("waits for a page opened in a background tab to be shown", () => {
		setVisibility("hidden");

		renderHook(() => useEnterpriseAgentHealthcheckRefresh());
		expect(mockRunHealthcheck).not.toHaveBeenCalled();

		act(() => setVisibility("visible"));
		expect(mockRunHealthcheck).toHaveBeenCalledTimes(1);
	});

	test("does not start a second check while the agent panel is already checking", () => {
		setAgentChatHealthcheck({ status: "checking", target: "enterprise" });

		renderHook(() => useEnterpriseAgentHealthcheckRefresh());
		expect(mockRunHealthcheck).not.toHaveBeenCalled();

		act(() => setAgentChatHealthcheck({ status: "available", target: "enterprise" }));
		wait(REFRESH_INTERVAL);
		expect(mockRunHealthcheck).toHaveBeenCalledTimes(1);
	});

	test("does not check outside a GES workspace", () => {
		mockConf = { enterprise: {} };

		renderHook(() => useEnterpriseAgentHealthcheckRefresh());
		wait(REFRESH_INTERVAL);

		expect(mockRunHealthcheck).not.toHaveBeenCalled();
	});

	test("leaves the docportal to its own healthcheck", () => {
		mockPlatform = { isWeb: false, isTauri: false };

		renderHook(() => useEnterpriseAgentHealthcheckRefresh());
		wait(REFRESH_INTERVAL);

		expect(mockRunHealthcheck).not.toHaveBeenCalled();
	});
});
