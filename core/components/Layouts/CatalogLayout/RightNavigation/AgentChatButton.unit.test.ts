import { AGENT_CHAT_AUTO_OPENED_KEY } from "@ext/agent/components/hooks/useAgentChatAutoOpen";
import {
	setAgentChatHealthcheck,
	useAgentChatHealthcheckStore,
} from "@ext/agent/components/store/AgentChatHealthcheckStore";
import { AGENT_CHAT_PANEL_ID, setAgentChatIsOpen } from "@ext/agent/components/store/AgentChatIsOpenStore";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useFloatingPanelStore } from "@ui-kit/FloatingPanel";
import type { ReactNode } from "react";
import { AgentChatButton } from "./AgentChatButton";

type Conf = {
	enterprise: { gesUrl?: string };
	enterpriseCloud: { url?: string; enabled?: boolean };
};

const SOME_MODELS = [{ id: "0", name: "deepseek-v4-flash", title: "DeepSeek V4 Flash", type: "openai" as const }];

let mockConf: Conf = { enterprise: {}, enterpriseCloud: {} };
let mockCloudHealthcheck = jest.fn();
let mockCloudModels = jest.fn();
let mockEnterpriseHealthcheck = jest.fn();
let mockEnterpriseModels = jest.fn();
let mockUser = { id: "user-id", mail: "user@example.com" };

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "web",
}));

jest.mock("@ui-kit/GlassToolbar", () => {
	const React = require("react");
	return {
		GlassToolbar: ({ children }: { children: ReactNode }) => React.createElement("div", null, children),
		GlassToolbarIcon: () => null,
		GlassToolbarText: ({ children }: { children: ReactNode }) => React.createElement("span", null, children),
		GlassToolbarToggleButton: React.forwardRef(
			(
				{ children, disabled, onClick }: { children: ReactNode; disabled?: boolean; onClick: () => void },
				ref: React.Ref<HTMLButtonElement>,
			) => React.createElement("button", { disabled, onClick, ref, type: "button" }, children),
		),
	};
});

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		get value() {
			return { conf: mockConf, user: { info: mockUser } };
		},
	},
}));

jest.mock("@core-ui/ContextServices/SourceDataService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: [] },
}));

jest.mock("@ext/agent/components/hooks/useAgentChatVisibility", () => ({
	useAgentChatVisibility: () => ({ showToggle: true, showBrowserReveal: false }),
}));

jest.mock("@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData.ts", () => ({
	getEnterpriseSourceData: () => ({ token: "ges-token" }),
}));

jest.mock("@ext/enterprise/EnterpriseApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: class {
		healthcheckAiAgent(token: string) {
			return mockEnterpriseHealthcheck(token);
		}
		listAiAgentModels(token: string) {
			return mockEnterpriseModels(token);
		}
	},
}));

jest.mock("@ext/enterprise-cloud/GesCloudApi", () => ({
	GesCloudApi: class {
		healthcheckAiAgent() {
			return mockCloudHealthcheck();
		}
		listAiAgentModels() {
			return mockCloudModels();
		}
	},
}));

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const renderButton = () => render(require("react").createElement(AgentChatButton) as ReactNode);

const clickToggle = () => {
	renderButton();
	fireEvent.click(screen.getByRole("button"));
};

const healthcheck = () => useAgentChatHealthcheckStore.getState().state;
const isOpen = () => useFloatingPanelStore.getState().panels[AGENT_CHAT_PANEL_ID]?.isOpen ?? false;

describe("AgentChatButton", () => {
	beforeEach(() => {
		mockConf = { enterprise: {}, enterpriseCloud: {} };
		mockCloudHealthcheck = jest.fn();
		mockCloudModels = jest.fn().mockResolvedValue({ models: SOME_MODELS, modelPickAvailable: true });
		mockEnterpriseHealthcheck = jest.fn();
		mockEnterpriseModels = jest.fn().mockResolvedValue({ models: SOME_MODELS, modelPickAvailable: true });
		mockUser = { id: "user-id", mail: "user@example.com" };
		window.localStorage.clear();
		window.localStorage.setItem(`${AGENT_CHAT_AUTO_OPENED_KEY}:user@example.com`, "true");
		useFloatingPanelStore.setState(useFloatingPanelStore.getInitialState(), true);
		useFloatingPanelStore.getState().registerPanel({ id: AGENT_CHAT_PANEL_ID, title: "Agent" });
		setAgentChatIsOpen(false);
		setAgentChatHealthcheck({ status: "idle" });
	});

	test("marks the agent available in the cloud when the backend reports it is up", async () => {
		mockConf.enterpriseCloud = { url: "https://cloud", enabled: true };
		mockCloudHealthcheck.mockResolvedValue({ available: true });

		clickToggle();

		expect(isOpen()).toBe(true);
		await waitFor(() =>
			expect(healthcheck()).toEqual({
				status: "available",
				target: "enterprise-cloud",
				models: SOME_MODELS,
				modelPickAvailable: true,
			}),
		);
	});

	test("marks the cloud agent unavailable when the backend is down", async () => {
		mockConf.enterpriseCloud = { url: "https://cloud", enabled: true };
		mockCloudHealthcheck.mockResolvedValue({ available: false, reason: "unavailable" });

		clickToggle();

		await waitFor(() =>
			expect(healthcheck()).toEqual({ status: "unavailable", target: "enterprise-cloud", reason: "unavailable" }),
		);
		expect(isOpen()).toBe(true);
		expect(mockCloudModels).not.toHaveBeenCalled();
	});

	test("marks the cloud agent unavailable with a balance reason when the plan is out of balance", async () => {
		mockConf.enterpriseCloud = { url: "https://cloud", enabled: true };
		mockCloudHealthcheck.mockResolvedValue({ available: false, reason: "balance_empty" });

		clickToggle();

		await waitFor(() =>
			expect(healthcheck()).toEqual({
				status: "unavailable",
				target: "enterprise-cloud",
				reason: "balance_empty",
			}),
		);
		expect(mockCloudModels).not.toHaveBeenCalled();
	});

	test("marks the cloud agent unavailable with an access reason when the user has no AI agent access", async () => {
		mockConf.enterpriseCloud = { url: "https://cloud", enabled: true };
		mockCloudHealthcheck.mockResolvedValue({ available: false, reason: "access_denied" });

		clickToggle();

		await waitFor(() =>
			expect(healthcheck()).toEqual({
				status: "unavailable",
				target: "enterprise-cloud",
				reason: "access_denied",
			}),
		);
		expect(isOpen()).toBe(true);
		expect(mockCloudModels).not.toHaveBeenCalled();
	});

	test("marks the cloud agent unavailable with a restriction reason when the member access is restricted", async () => {
		mockConf.enterpriseCloud = { url: "https://cloud", enabled: true };
		mockCloudHealthcheck.mockResolvedValue({ available: false, reason: "access_restricted" });

		clickToggle();

		await waitFor(() =>
			expect(healthcheck()).toEqual({
				status: "unavailable",
				target: "enterprise-cloud",
				reason: "access_restricted",
			}),
		);
		expect(isOpen()).toBe(true);
		expect(mockCloudModels).not.toHaveBeenCalled();
	});

	test("marks the cloud agent unavailable when the model list is empty", async () => {
		mockConf.enterpriseCloud = { url: "https://cloud", enabled: true };
		mockCloudHealthcheck.mockResolvedValue({ available: true });
		mockCloudModels.mockResolvedValue({ models: [], modelPickAvailable: true });

		clickToggle();

		await waitFor(() => expect(healthcheck()).toEqual({ status: "unavailable", target: "enterprise-cloud" }));
	});

	test("marks the cloud agent unavailable when fetching models fails", async () => {
		mockConf.enterpriseCloud = { url: "https://cloud", enabled: true };
		mockCloudHealthcheck.mockResolvedValue({ available: true });
		mockCloudModels.mockResolvedValue(null);

		clickToggle();

		await waitFor(() => expect(healthcheck()).toEqual({ status: "unavailable", target: "enterprise-cloud" }));
	});

	test("checks GES with the enterprise token", async () => {
		mockConf.enterprise = { gesUrl: "https://ges" };
		mockEnterpriseHealthcheck.mockResolvedValue("available");

		clickToggle();

		await waitFor(() =>
			expect(healthcheck()).toEqual({
				status: "available",
				target: "enterprise",
				gesUrl: "https://ges",
				models: SOME_MODELS,
				modelPickAvailable: true,
			}),
		);
		expect(mockEnterpriseHealthcheck).toHaveBeenCalledWith("ges-token");
		expect(mockEnterpriseModels).toHaveBeenCalledWith("ges-token");
	});

	test("marks modelPickAvailable as false when GES reports the legacy plugin", async () => {
		mockConf.enterprise = { gesUrl: "https://ges" };
		mockEnterpriseHealthcheck.mockResolvedValue("available");
		mockEnterpriseModels.mockResolvedValue({ models: SOME_MODELS, modelPickAvailable: false });

		clickToggle();

		await waitFor(() =>
			expect(healthcheck()).toEqual({
				status: "available",
				target: "enterprise",
				gesUrl: "https://ges",
				models: SOME_MODELS,
				modelPickAvailable: false,
			}),
		);
	});

	test("marks the agent unavailable when the GES healthcheck fails", async () => {
		mockConf.enterprise = { gesUrl: "https://ges" };
		mockEnterpriseHealthcheck.mockResolvedValue("unavailable");

		clickToggle();

		await waitFor(() =>
			expect(healthcheck()).toEqual({ status: "unavailable", target: "enterprise", gesUrl: "https://ges" }),
		);
		expect(mockEnterpriseModels).not.toHaveBeenCalled();
	});

	test("does nothing outside GES and the cloud", async () => {
		clickToggle();

		expect(isOpen()).toBe(false);
		expect(healthcheck()).toEqual({ status: "idle" });
		expect(mockCloudHealthcheck).not.toHaveBeenCalled();
		expect(mockEnterpriseHealthcheck).not.toHaveBeenCalled();
	});

	test("automatically opens the chat for a user opening a catalog for the first time", () => {
		mockConf.enterpriseCloud = { url: "https://cloud", enabled: true };
		window.localStorage.removeItem(`${AGENT_CHAT_AUTO_OPENED_KEY}:user@example.com`);

		renderButton();

		expect(isOpen()).toBe(true);
		expect(window.localStorage.getItem(`${AGENT_CHAT_AUTO_OPENED_KEY}:user@example.com`)).toBe("true");
	});

	test("does not automatically open the chat again for a user who has already opened a catalog", () => {
		mockConf.enterpriseCloud = { url: "https://cloud", enabled: true };

		renderButton();

		expect(isOpen()).toBe(false);
	});

	test("automatically opens the chat for another user on the same browser", () => {
		mockConf.enterpriseCloud = { url: "https://cloud", enabled: true };
		mockUser = { id: "another-user-id", mail: "another@example.com" };

		renderButton();

		expect(isOpen()).toBe(true);
		expect(window.localStorage.getItem(`${AGENT_CHAT_AUTO_OPENED_KEY}:another@example.com`)).toBe("true");
	});

	test("does not automatically open the chat for Enterprise", () => {
		mockConf.enterprise = { gesUrl: "https://ges" };
		window.localStorage.removeItem(`${AGENT_CHAT_AUTO_OPENED_KEY}:user@example.com`);

		renderButton();

		expect(isOpen()).toBe(false);
		expect(window.localStorage.getItem(`${AGENT_CHAT_AUTO_OPENED_KEY}:user@example.com`)).toBeNull();
	});

	test("runs the healthcheck when the panel is already open without a click", async () => {
		mockConf.enterpriseCloud = { url: "https://cloud", enabled: true };
		mockCloudHealthcheck.mockResolvedValue({ available: true });
		setAgentChatIsOpen(true);

		renderButton();

		await waitFor(() =>
			expect(healthcheck()).toEqual({
				status: "available",
				target: "enterprise-cloud",
				models: SOME_MODELS,
				modelPickAvailable: true,
			}),
		);
		expect(mockCloudHealthcheck).toHaveBeenCalledTimes(1);
	});

	test("does not re-run the healthcheck when the panel opens while already unavailable", async () => {
		mockConf.enterpriseCloud = { url: "https://cloud", enabled: true };
		mockCloudHealthcheck.mockResolvedValue({ available: false, reason: "unavailable" });
		setAgentChatHealthcheck({ status: "unavailable", target: "enterprise-cloud", reason: "unavailable" });
		setAgentChatIsOpen(true);

		renderButton();

		expect(mockCloudHealthcheck).not.toHaveBeenCalled();
	});

	test("ignores a second click while the healthcheck is running", async () => {
		mockConf.enterpriseCloud = { url: "https://cloud", enabled: true };
		let resolveHealthcheck: (value: { available: boolean; reason?: string }) => void = () => {};
		mockCloudHealthcheck.mockReturnValue(
			new Promise<{ available: boolean; reason?: string }>((resolve) => {
				resolveHealthcheck = resolve;
			}),
		);

		clickToggle();
		expect(screen.getByRole("button").hasAttribute("disabled")).toBe(true);
		fireEvent.click(screen.getByRole("button"));

		expect(mockCloudHealthcheck).toHaveBeenCalledTimes(1);

		resolveHealthcheck({ available: true });
		await waitFor(() =>
			expect(healthcheck()).toEqual({
				status: "available",
				target: "enterprise-cloud",
				models: SOME_MODELS,
				modelPickAvailable: true,
			}),
		);
	});
});
