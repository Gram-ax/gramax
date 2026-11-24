import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import type { OrganizationListItem } from "@ext/enterprise-cloud/GesCloudApi";
import type { GesCloudOrganizationStore } from "@ext/enterprise-cloud/ui-logic/stores/GesCloudOrganizationStore/GesCloudOrganizationStore";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import GesCloudLinkOrganizationSwitch from "./GesCloudLinkOrganizationSwitch";

type StoreState = Pick<GesCloudOrganizationStore, "organizations" | "isLoading" | "error">;

const mockPushPath = jest.fn().mockResolvedValue(undefined);
const mockSwitchOrganization = jest.fn();
const organization: OrganizationListItem = {
	type: "organization",
	organizationInfo: { id: "6dtad", name: "Docs", redirectUrl: "", apiUrl: "", current: false },
};
const loadedState: StoreState = { organizations: [organization], isLoading: false, error: null };
let mockStoreState: StoreState = loadedState;

jest.mock("@core/Api/useRouter", () => ({
	useRouter: () => ({ pushPath: mockPushPath }),
}));
jest.mock("./useSwitchOrganization", () => () => ({ switchOrganization: mockSwitchOrganization, isSwitching: false }));
jest.mock("@ext/enterprise-cloud/ui-logic/stores/GesCloudOrganizationStore/GesCloudOrganizationStore.provider", () => ({
	useGesCloudOrganizationStore: (selector: (state: StoreState) => unknown) => selector(mockStoreState),
}));
jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	resetValue: jest.fn(),
}));
jest.unmock("ics-ui-kit/components/dialog");
jest.mock("@ext/localization/locale/translate", () => (key: string) => key);

describe("GesCloudLinkOrganizationSwitch", () => {
	afterEach(() => {
		mockStoreState = loadedState;
		mockSwitchOrganization.mockReset();
		jest.clearAllMocks();
	});

	it("switches the organization and keeps the link on confirm", async () => {
		mockSwitchOrganization.mockImplementation(async (_: OrganizationListItem, onSwitched: () => void) => {
			onSwitched();
			return "switched";
		});
		render(<GesCloudLinkOrganizationSwitch organizationId="6dtad" />);

		fireEvent.click(screen.getByText("enterprise-cloud.link-organization-switch.action"));

		await waitFor(() => expect(ModalToOpenService.resetValue).toHaveBeenCalled());
		expect(mockSwitchOrganization).toHaveBeenCalledWith(organization, expect.any(Function));
		expect(mockPushPath).not.toHaveBeenCalled();
	});

	it.each([
		["forbidden", "enterprise-cloud.organization-access-denied.title"],
		["unauthorized", "enterprise-cloud.session-expired.title"],
	])("shows the %s refusal in place of the confirmation", async (reason, title) => {
		mockSwitchOrganization.mockResolvedValue(reason);
		render(<GesCloudLinkOrganizationSwitch organizationId="6dtad" />);

		fireEvent.click(screen.getByText("enterprise-cloud.link-organization-switch.action"));

		expect(await screen.findByText(title)).toBeTruthy();
		expect(ModalToOpenService.resetValue).not.toHaveBeenCalled();

		fireEvent.click(screen.getByText("ok"));

		expect(mockPushPath).toHaveBeenCalledWith("/");
	});

	it("leaves the link on cancel so a refresh does not ask again", () => {
		render(<GesCloudLinkOrganizationSwitch organizationId="6dtad" />);

		fireEvent.click(screen.getByText("cancel"));

		expect(mockPushPath).toHaveBeenCalledWith("/");
		expect(mockSwitchOrganization).not.toHaveBeenCalled();
	});

	it("leaves the link when the dialog is dismissed with Escape", () => {
		render(<GesCloudLinkOrganizationSwitch organizationId="6dtad" />);

		fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

		expect(mockPushPath).toHaveBeenCalledWith("/");
		expect(mockSwitchOrganization).not.toHaveBeenCalled();
	});

	it("does not switch while the organization list is loading", () => {
		mockStoreState = { organizations: [], isLoading: true, error: null };
		render(<GesCloudLinkOrganizationSwitch organizationId="6dtad" />);

		fireEvent.click(screen.getByText("enterprise-cloud.link-organization-switch.action"));

		expect(screen.getByText("enterprise-cloud.link-organization-switch.message")).toBeTruthy();
		expect(mockSwitchOrganization).not.toHaveBeenCalled();
	});

	it("shows no access when the organization is not in the loaded list", () => {
		mockStoreState = { organizations: [], isLoading: false, error: null };
		render(<GesCloudLinkOrganizationSwitch organizationId="6dtad" />);

		expect(screen.getByText("enterprise-cloud.organization-access-denied.title")).toBeTruthy();
		expect(screen.queryByText("enterprise-cloud.link-organization-switch.action")).toBeNull();

		fireEvent.click(screen.getByText("ok"));

		expect(mockPushPath).toHaveBeenCalledWith("/");
	});

	it("shows a load error when the organization list failed to load", () => {
		mockStoreState = { organizations: [], isLoading: false, error: "Failed to get user organizations: 500" };
		render(<GesCloudLinkOrganizationSwitch organizationId="6dtad" />);

		expect(screen.getByText("enterprise-cloud.link-organization-switch.load-error")).toBeTruthy();
		expect(screen.queryByText("enterprise-cloud.link-organization-switch.action")).toBeNull();

		fireEvent.click(screen.getByText("close"));

		expect(mockPushPath).toHaveBeenCalledWith("/");
	});
});
