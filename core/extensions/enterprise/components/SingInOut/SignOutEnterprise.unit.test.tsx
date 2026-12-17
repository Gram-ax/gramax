/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers use __esModule. */
import type { ClientWorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import SignOutEnterprise from "./SignOutEnterprise";

const mockLogout = jest.fn();
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: (url: string) => mockLogout(url) },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => ({ getLogoutEnterpriseUrl: (path: string) => path }),
}));
jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	__esModule: true,
	default: { setValue: jest.fn(), resetValue: jest.fn() },
}));
jest.mock("@ext/localization/locale/translate", () => ({ __esModule: true, default: (key: string) => key }));
jest.mock("@ui-kit/AlertDialog", () => jest.requireActual("ics-ui-kit/components/alert-dialog"));

const GES_URL = "https://ges.example.com";
const workspaceConfig = {
	name: "Enterprise",
	path: "/enterprise",
	enterprise: { gesUrl: GES_URL },
} as ClientWorkspaceConfig;

describe("SignOutEnterprise", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		localStorage.clear();
		global.refreshPage = jest.fn().mockResolvedValue(undefined);
		mockLogout.mockResolvedValue(undefined);
	});

	test("signs out without saving the server address in browser storage", async () => {
		render(<SignOutEnterprise onClose={jest.fn()} workspaceConfig={workspaceConfig} />);
		fireEvent.click(screen.getByRole("button", { name: "exit" }));
		await waitFor(() => expect(global.refreshPage).toHaveBeenCalledTimes(1));
		expect(mockLogout).toHaveBeenCalledWith(workspaceConfig.path);
		expect(localStorage.getItem("lastGesUrl")).toBeNull();
	});

	test("does not sign out when the dialog is cancelled", () => {
		render(<SignOutEnterprise onClose={jest.fn()} workspaceConfig={workspaceConfig} />);
		fireEvent.click(screen.getByRole("button", { name: "cancel" }));
		expect(mockLogout).not.toHaveBeenCalled();
	});
});
