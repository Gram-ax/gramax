import { fireEvent, render, screen } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import UserMenu from "./UserMenu";

const mockPlatform = { isDocportal: false, isTauri: false, isWeb: true };
const mockSession = { isCurrentEnterpriseSession: false, shouldOpenTauriGesModal: false };
const mockOnLogoutClick = jest.fn();
const mockRelocateToUrl = jest.fn();

jest.mock("@components/HomePage/HomeLayoutControls", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () =>
		jest
			.requireActual<typeof import("react")>("react")
			.createElement("div", { "data-testid": "home-layout-controls" }),
}));
jest.mock("@components/HomePage/leaveEditModeGuard", () => ({ leaveEditModeGuard: jest.fn().mockResolvedValue(true) }));
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({}) }));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {
		getAuthUrl: (_router: unknown, isLogged: boolean) => (isLogged ? "/api/auth/logout" : "/api/auth/login"),
	};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	setValue: jest.fn(),
}));
jest.mock("@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: {},
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	value: {
		conf: {},
		isLogged: false,
		workspace: { current: "", workspaces: [] },
	},
}));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => mockPlatform }));
jest.mock("@ext/enterprise/components/SingInOut/hooks/useDesktopEnterpriseSession", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => mockSession,
}));
jest.mock("@ext/enterprise/components/SingInOut/hooks/useSignOut", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => ({ onLogoutClick: mockOnLogoutClick }),
}));
jest.mock("@ext/enterprise/components/SingInOut/hooks/useSignIn", () => ({
	relocateToUrl: (url: string) => mockRelocateToUrl(url),
}));
jest.mock("@ext/enterprise/components/SingInOut/SignInEnterprise", () => ({ useEnterpriseSignIn: () => jest.fn() }));
jest.mock("@ext/enterprise-cloud/GesCloudApi", () => ({ GesCloudApi: { getCloudInstanceUrl: jest.fn() } }));
jest.mock("@ext/localization/locale/translate", () => (key: string) => key);
jest.mock("@ext/toggleFeatures/features", () => ({ feature: () => false }));
jest.mock("@ui-kit/Avatar", () => {
	const React = jest.requireActual<typeof import("react")>("react");
	const Element = ({ children }: { children?: ReactNode }) => React.createElement("div", null, children);
	return {
		Avatar: Element,
		AvatarFallback: Element,
		AvatarLabel: Element,
		AvatarLabelAvatar: Element,
		AvatarLabelDescription: Element,
		AvatarLabelTitle: Element,
		getAvatarFallback: () => "",
	};
});
jest.mock("@ui-kit/Dropdown", () => {
	const React = jest.requireActual<typeof import("react")>("react");
	const Element = ({ children }: { children?: ReactNode }) => React.createElement("div", null, children);
	return {
		DropdownMenu: Element,
		DropdownMenuContent: ({
			children,
			onCloseAutoFocus,
		}: {
			children?: ReactNode;
			onCloseAutoFocus?: () => void;
		}) =>
			React.createElement(
				"div",
				null,
				children,
				React.createElement("button", { onClick: onCloseAutoFocus, type: "button" }, "Close menu"),
			),
		DropdownMenuGroup: Element,
		DropdownMenuItem: ({ children, onSelect }: { children?: ReactNode; onSelect?: () => void }) =>
			React.createElement("button", { onClick: onSelect, type: "button" }, children),
		DropdownMenuLabel: Element,
		DropdownMenuSeparator: () => null,
		DropdownMenuTriggerButton: Element,
	};
});
jest.mock("@ui-kit/Icon", () => ({ Icon: () => null }));
jest.mock("@ui-kit/Tooltip", () => {
	const React = jest.requireActual<typeof import("react")>("react");
	const Element = ({ children }: { children?: ReactNode }) => React.createElement("div", null, children);
	return { Tooltip: Element, TooltipContent: Element, TooltipTrigger: Element };
});
jest.mock("./AppSettingsTrigger", () => ({ openAppSettings: jest.fn() }));
jest.mock("./ThemeMenuItem", () => ({ ThemeMenuItem: () => null }));

describe("UserMenu", () => {
	afterEach(() => {
		mockPlatform.isDocportal = false;
		mockSession.isCurrentEnterpriseSession = false;
		jest.clearAllMocks();
	});

	it("does not mount homepage controls outside the homepage", () => {
		render(createElement(UserMenu));

		expect(screen.queryByTestId("home-layout-controls")).toBeNull();
	});

	it("mounts homepage controls when used on the homepage", () => {
		render(createElement(UserMenu, { showHomeLayoutControls: true }));

		expect(screen.getByTestId("home-layout-controls")).toBeTruthy();
	});

	it("signs the portal reader out through the portal logout route", () => {
		mockPlatform.isDocportal = true;
		mockSession.isCurrentEnterpriseSession = true;
		render(createElement(UserMenu));

		fireEvent.click(screen.getByText("sing-out"));

		expect(mockRelocateToUrl).toHaveBeenCalledWith("/api/auth/logout");
		expect(mockOnLogoutClick).not.toHaveBeenCalled();
	});

	it("opens the workspace sign-out in the editor after the menu closes", () => {
		mockSession.isCurrentEnterpriseSession = true;
		render(createElement(UserMenu));

		fireEvent.click(screen.getByText("sing-out"));

		expect(mockOnLogoutClick).not.toHaveBeenCalled();

		fireEvent.click(screen.getByRole("button", { name: "Close menu" }));

		expect(mockOnLogoutClick).toHaveBeenCalledTimes(1);
		expect(mockRelocateToUrl).not.toHaveBeenCalled();
	});
});
