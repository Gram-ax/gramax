import { Level } from "@ext/settings/logic/settings";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import AppSettingsEditor from "./AppSettingsEditor";

const mockResetSettings = jest.fn();
const mockUpdateSettings = jest.fn();
const mockWorkspaceFormBody = jest.fn();

const CURRENT_WORKSPACE = { path: "/current", name: "Current" };
const OTHER_WORKSPACE = { path: "/other", name: "Other" };

const mockPageDataContext = { conf: { isReadOnly: false } };

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		get value() {
			return mockPageDataContext;
		},
	},
}));

jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		current: jest.fn(() => ({ path: "/current", name: "Current" })),
		workspaces: jest.fn(() => [
			{ path: "/current", name: "Current" },
			{ path: "/other", name: "Other" },
		]),
	},
}));

jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: { data: null }) => unknown) => selector({ data: null }),
}));

jest.mock("@core-ui/utils/initGlobalFuncs", () => ({
	refreshPage: jest.fn(),
}));

jest.mock("zustand", () => ({
	...jest.requireActual("zustand"),
	useStore: (store: { getState: () => unknown }, selector: (state: unknown) => unknown) => selector(store.getState()),
}));

jest.mock("@ext/settings/logic/cachedSettingsStore", () => ({
	cachedSettingsStore: (() => {
		// The app-level form reads `appValues` (see AppSettingsEditor: useStore(..., s => s.appValues)).
		const settings = {
			general: { language: "en", theme: "dark" },
			services: {},
			"compress-images": { enabled: false, rules: [] },
		};
		const state = { values: settings, appValues: settings };
		return {
			getState: () => state,
		};
	})(),
}));

jest.mock("@ext/settings/logic/hooks", () => ({
	useResetSettings: () => mockResetSettings,
	useUpdateSettings: () => mockUpdateSettings,
}));

jest.mock("@ext/settings/logic/schemaUtils", () => ({
	extractDefaults: () => ({ general: { language: "ru", theme: "light" }, services: {} }),
	getByPath: (obj: Record<string, unknown>, path: string) =>
		path.split(".").reduce<unknown>((acc, key) => (acc as Record<string, unknown> | undefined)?.[key], obj),
	isClientOverridable: () => true,
}));

jest.mock("@core-ui/PlatformService", () => ({
	PlatformServiceNew: { isHostedSsr: false },
}));

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

jest.mock("@ext/toggleFeatures/features", () => ({
	currentFeatureTarget: () => 1 << 1,
	feature: () => true,
	FeatureTarget: () => ({
		none: 0,
		web: 1 << 0,
		desktop: 1 << 1,
		docportal: 1 << 2,
		static: 1 << 3,
		all: (1 << 0) | (1 << 1) | (1 << 2) | (1 << 3),
	}),
}));

jest.mock("@ui-kit/Dialog", () => ({
	Dialog: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	DialogBody: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	DialogClose: ({ children }: { children: ReactNode }) =>
		require("react").createElement("button", { type: "button" }, children),
	DialogContent: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	DialogDescription: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	DialogTitle: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
}));

jest.mock("@ui-kit/Form", () => ({
	Form: ({ children }: { children: ReactNode }) =>
		require("react").createElement(require("react").Fragment, null, children),
	FormBody: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	FormDivider: () => null,
	FormFooter: () => null,
	FormHeader: () => null,
	FormStack: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	FormField: ({
		control,
		controlSuffix,
	}: {
		control?: (props: { field: { value: string; onChange: () => void } }) => ReactNode;
		controlSuffix?: ReactNode;
	}) =>
		require("react").createElement(
			"div",
			null,
			control?.({ field: { value: "", onChange: () => {} } }),
			controlSuffix,
		),
}));

jest.mock("@ui-kit/Select", () => ({
	Select: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	SelectContent: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	SelectItem: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	SelectTrigger: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	SelectValue: () => null,
}));

jest.mock("@ui-kit/Icon", () => ({
	Icon: () => null,
}));

jest.mock("@ui-kit/Button", () => ({
	Button: ({ children }: { children: ReactNode }) =>
		require("react").createElement("button", { type: "button" }, children),
}));

jest.mock("@ui-kit/Loader", () => ({
	Loader: () => null,
}));

jest.mock("@ui-kit/Sidebar", () => ({
	Sidebar: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	SidebarContent: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	SidebarGroup: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	SidebarGroupContent: ({ children }: { children: ReactNode }) =>
		require("react").createElement("div", null, children),
	SidebarGroupLabel: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	SidebarHeader: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	SidebarMenu: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	SidebarMenuButton: ({ children }: { children: ReactNode }) =>
		require("react").createElement("button", { type: "button" }, children),
	SidebarMenuItem: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	SidebarProvider: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	SidebarSeparator: () => null,
}));

jest.mock("@ext/enterprise/components/admin/ui-kit/ConfirmationDialog", () => ({
	ConfirmationDialog: () => null,
}));

jest.mock("@ext/errorHandlers/client/components/ModalErrorHandler", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ children }: { children: ReactNode }) =>
		require("react").createElement(require("react").Fragment, null, children),
}));

jest.mock("@ext/catalog/actions/propsEditor/components/CatalogPropsEditorBody", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));

jest.mock("@ext/workspace/components/EditWorkspaceFormBody", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	WORKSPACE_TABS: {},
	default: (props: unknown) => {
		mockWorkspaceFormBody(props);
		return null;
	},
}));

jest.mock("@ext/catalog/actions/propsEditor/components/Sections", () => ({
	GitSettingsTabs: {},
	SettingsTabs: {},
}));

jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { useCheckPermission: () => false },
}));

let mockVisibleFeatures: { name: string }[] = [];

jest.mock("@ext/toggleFeatures/logic/useVisibleFeatures", () => ({
	useVisibleFeatures: () => mockVisibleFeatures,
}));

jest.mock("@ext/agent/components/settings/useAgentSecrets", () => ({
	useAgentSecrets: () => ({ save: jest.fn(), isDirty: false }),
}));

jest.mock("@ext/agent/components/hooks/useAgentChatVisibility", () => ({
	useAgentChatVisibility: () => ({ showToggle: false }),
}));

describe("AppSettingsEditor", () => {
	beforeEach(() => {
		mockVisibleFeatures = [{ name: "cloud" }];
		mockWorkspaceFormBody.mockClear();
		mockPageDataContext.conf.isReadOnly = false;
	});

	it("edits the workspace it was opened for, not the active one", () => {
		render(
			require("react").createElement(AppSettingsEditor, {
				defaultLevel: Level.workspace,
				workspacePath: OTHER_WORKSPACE.path,
			}),
		);

		expect(mockWorkspaceFormBody).toHaveBeenCalledWith(
			expect.objectContaining({ workspace: expect.objectContaining({ path: OTHER_WORKSPACE.path }) }),
		);
	});

	it("falls back to the active workspace when no path is given", () => {
		render(require("react").createElement(AppSettingsEditor, { defaultLevel: Level.workspace }));

		expect(mockWorkspaceFormBody).toHaveBeenCalledWith(
			expect.objectContaining({ workspace: expect.objectContaining({ path: CURRENT_WORKSPACE.path }) }),
		);
	});

	it("does not fall back to the active workspace when the path is unknown", () => {
		render(
			require("react").createElement(AppSettingsEditor, {
				defaultLevel: Level.workspace,
				workspacePath: "/gone",
			}),
		);

		expect(mockWorkspaceFormBody).not.toHaveBeenCalled();
	});

	it("provides react-hook-form context for setting reset buttons", () => {
		expect(() => render(require("react").createElement(AppSettingsEditor))).not.toThrow();
	});

	it("applies field reset to the form without persisting immediately", () => {
		render(require("react").createElement(AppSettingsEditor));

		fireEvent.click(screen.getAllByLabelText("app-settings.actions.reset-field")[0]);

		expect(mockResetSettings).not.toHaveBeenCalled();
		expect(mockUpdateSettings).not.toHaveBeenCalled();
	});

	it("keeps the experimental features tab while there is something to toggle", () => {
		render(require("react").createElement(AppSettingsEditor));

		expect(screen.queryByText("app-settings.tabs.experimental-features")).not.toBeNull();
	});

	it("hides the experimental features tab when no feature is available", () => {
		mockVisibleFeatures = [];

		render(require("react").createElement(AppSettingsEditor));

		expect(screen.queryByText("app-settings.tabs.experimental-features")).toBeNull();
	});
});
