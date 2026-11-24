import { act, render } from "@testing-library/react";
import AgentChatService from "./AgentChatService";
import { type AgentChatHealthcheckStatus, setAgentChatHealthcheck } from "./store/AgentChatHealthcheckStore";

const mockUseAgentChatPanel = jest.fn();
const mockPlatform = { isDocportal: false };
const mockConf = { isReadOnly: false };

jest.mock("./hooks/useAgentChatPanel", () => ({ useAgentChatPanel: () => mockUseAgentChatPanel() }));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => mockPlatform }));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: {
		get value() {
			return { conf: mockConf };
		},
	},
}));

const setHealthcheck = (status: AgentChatHealthcheckStatus) => act(() => setAgentChatHealthcheck({ status }));

const openPortal = () => {
	mockPlatform.isDocportal = true;
	mockConf.isReadOnly = true;
};

describe("AgentChatService", () => {
	beforeEach(() => {
		mockUseAgentChatPanel.mockClear();
		mockPlatform.isDocportal = false;
		mockConf.isReadOnly = false;
		setAgentChatHealthcheck({ status: "idle" });
	});

	test("keeps the agent chat in the web and desktop editors", () => {
		render(<AgentChatService.Init />);

		expect(mockUseAgentChatPanel).toHaveBeenCalled();
	});

	test("starts an agent session on DocPortal once its agent answers the healthcheck", () => {
		openPortal();
		render(<AgentChatService.Init />);

		setHealthcheck("available");

		expect(mockUseAgentChatPanel).toHaveBeenCalled();
	});

	test("starts no agent session on DocPortal before its agent answers the healthcheck", () => {
		openPortal();
		render(<AgentChatService.Init />);

		setHealthcheck("checking");

		expect(mockUseAgentChatPanel).not.toHaveBeenCalled();
	});

	test("starts no agent session on DocPortal without an available agent", () => {
		openPortal();
		render(<AgentChatService.Init />);

		setHealthcheck("unavailable");

		expect(mockUseAgentChatPanel).not.toHaveBeenCalled();
	});

	test("keeps the DocPortal session while the agent is checked again", () => {
		openPortal();
		render(<AgentChatService.Init />);
		setHealthcheck("available");
		mockUseAgentChatPanel.mockClear();

		setHealthcheck("checking");

		expect(mockUseAgentChatPanel).toHaveBeenCalled();
	});

	test("drops the DocPortal session when the agent becomes unavailable", () => {
		openPortal();
		render(<AgentChatService.Init />);
		setHealthcheck("available");
		mockUseAgentChatPanel.mockClear();

		setHealthcheck("unavailable");

		expect(mockUseAgentChatPanel).not.toHaveBeenCalled();
	});

	test("starts no agent session in a read-only app", () => {
		mockConf.isReadOnly = true;
		render(<AgentChatService.Init />);

		setHealthcheck("available");

		expect(mockUseAgentChatPanel).not.toHaveBeenCalled();
	});
});
