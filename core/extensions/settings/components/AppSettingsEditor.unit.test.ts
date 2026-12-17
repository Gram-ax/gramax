import { Level } from "@ext/settings/logic/settings";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ComponentProps, ReactNode } from "react";
import AppSettingsEditor from "./AppSettingsEditor";

const mockResetSettings = jest.fn();
const mockUpdateSettings = jest.fn();
const mockWorkspaceFormBody = jest.fn();
const mockCatalogFormBody = jest.fn();
let mockCatalogData: { name: string; sourceName?: string } | null = null;
let mockCanConfigureCatalog = false;
let mockObjectNotificationAccess = { showNotifications: false, showSubscribers: false };

const CURRENT_WORKSPACE = { path: "/current", name: "Current" };
const OTHER_WORKSPACE = { path: "/other", name: "Other" };

const mockPageDataContext = { conf: { isReadOnly: false } };

jest.mock("@ext/settings/components/shared", () => {
	const react = require("react");
	const passThrough = ({ children }: { children: ReactNode }) => react.createElement("div", null, children);

	return {
		...jest.requireActual("@ext/settings/components/shared/searchSettings"),
		...jest.requireActual("@ext/settings/components/shared/useSettingsSearch"),
		...jest.requireActual("@ext/settings/components/shared/settingsNavigateContext"),
		SettingsSearchInput: () => null,
		SettingsSearchResults: () => null,
		SettingsLayout: ({ navigation, children }: { navigation: ReactNode; children: ReactNode }) =>
			react.createElement("div", null, navigation, children),
		SettingsScrollArea: react.forwardRef(passThrough),
		SettingsPageHeaderSlot: () => null,
		SettingsFormField: ({
			title,
			description,
			render,
			labelSuffix,
		}: {
			title?: ReactNode;
			description?: ReactNode;
			render?: (field: { value: string; onChange: () => void }) => ReactNode;
			labelSuffix?: ReactNode;
		}) =>
			react.createElement(
				"div",
				null,
				react.createElement("span", null, title),
				react.createElement("span", null, description),
				render?.({ value: "", onChange: () => {} }),
				labelSuffix,
			),
		SettingsRow: ({ label, control }: { label: ReactNode; control: ReactNode }) =>
			react.createElement("div", null, label, control),
		settingsDescriptionClassName: "",
		settingsLabelClassName: "",
	};
});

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
	useCatalogPropsStore: (selector: (state: { data: typeof mockCatalogData }) => unknown) =>
		selector({ data: mockCatalogData }),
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
	getSchemaEntry: () => undefined,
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
	getFeatureList: () => [],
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
	IconButton: ({ children }: { children?: ReactNode }) =>
		require("react").createElement("button", { type: "button" }, children),
}));

jest.mock("@ui-kit/Loader", () => ({
	Loader: () => null,
}));

jest.mock("@ui-kit/Sidebar", () => ({
	Sidebar: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	SidebarContent: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
	SidebarFooter: ({ children }: { children: ReactNode }) => require("react").createElement("div", null, children),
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
	default: (props: unknown) => {
		mockCatalogFormBody(props);
		return null;
	},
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
	GitSettingsTabs: {
		gitLfs: { type: "button", key: "gitLfs", icon: "database" },
	},
	PortalSettingsTabs: {},
	SettingsTabs: {
		general: { type: "button", key: "general", icon: "settings" },
	},
}));

jest.mock("@ext/enterprise/notifications/subscriptions/objectNotificationsTab", () => ({
	...jest.requireActual("@ext/enterprise/notifications/subscriptions/objectNotificationsTab"),
	useObjectNotificationAccess: () => mockObjectNotificationAccess,
}));

jest.mock("@ext/security/logic/Permission/components/PermissionService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		useCheckPermission: () => mockCanConfigureCatalog,
		useCheckAnyCatalogPermission: () => false,
	},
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

const renderEditor = (props?: ComponentProps<typeof AppSettingsEditor>) =>
	render(
		require("react").createElement(TooltipProvider, null, require("react").createElement(AppSettingsEditor, props)),
	);

describe("AppSettingsEditor", () => {
	beforeEach(() => {
		mockVisibleFeatures = [{ name: "cloud" }];
		mockWorkspaceFormBody.mockClear();
		mockCatalogFormBody.mockClear();
		mockCatalogData = null;
		mockCanConfigureCatalog = false;
		mockObjectNotificationAccess = { showNotifications: false, showSubscribers: false };
		mockPageDataContext.conf.isReadOnly = false;
	});

	it("edits the workspace it was opened for, not the active one", () => {
		renderEditor({
			defaultLevel: Level.workspace,
			workspacePath: OTHER_WORKSPACE.path,
		});

		expect(mockWorkspaceFormBody).toHaveBeenCalledWith(
			expect.objectContaining({ workspace: expect.objectContaining({ path: OTHER_WORKSPACE.path }) }),
		);
	});

	it("falls back to the active workspace when no path is given", () => {
		renderEditor({ defaultLevel: Level.workspace });

		expect(mockWorkspaceFormBody).toHaveBeenCalledWith(
			expect.objectContaining({ workspace: expect.objectContaining({ path: CURRENT_WORKSPACE.path }) }),
		);
	});

	it("does not fall back to the active workspace when the path is unknown", () => {
		renderEditor({
			defaultLevel: Level.workspace,
			workspacePath: "/gone",
		});

		expect(mockWorkspaceFormBody).not.toHaveBeenCalled();
	});

	it("provides react-hook-form context for setting reset buttons", () => {
		expect(() => renderEditor()).not.toThrow();
	});

	it("applies field reset to the form without persisting immediately", () => {
		renderEditor();

		fireEvent.click(screen.getAllByLabelText("app-settings.actions.reset-field")[0]);

		expect(mockResetSettings).not.toHaveBeenCalled();
		expect(mockUpdateSettings).not.toHaveBeenCalled();
	});

	it("keeps the experimental features tab while there is something to toggle", () => {
		renderEditor();

		expect(screen.queryByText("app-settings.tabs.experimental-features")).not.toBeNull();
	});

	it("hides the experimental features tab when no feature is available", () => {
		mockVisibleFeatures = [];

		renderEditor();

		expect(screen.queryByText("app-settings.tabs.experimental-features")).toBeNull();
	});

	it("shows only notification tabs and opens on notifications for an editor without catalog configuration rights", () => {
		mockCatalogData = { name: "docs", sourceName: "https://git.example/docs.git" };
		mockCanConfigureCatalog = false;
		mockObjectNotificationAccess = { showNotifications: true, showSubscribers: true };

		renderEditor({ defaultLevel: Level.catalog });

		expect(screen.queryByText("forms.catalog-edit-props.tabs.general")).toBeNull();
		expect(screen.queryByText("forms.catalog-edit-props.tabs.gitLfs")).toBeNull();
		expect(screen.queryByText("forms.catalog-edit-props.sidebar.git")).toBeNull();
		expect(screen.queryByText("notifications.subscriptions.my-subscription")).not.toBeNull();
		expect(screen.queryByText("notifications.subscriptions.subscribers")).not.toBeNull();
		expect(mockCatalogFormBody).toHaveBeenCalledWith(expect.objectContaining({ activeTab: "notifications" }));
	});

	it("shows catalog, git, and notification tabs and opens on general for a catalog owner", () => {
		mockCatalogData = { name: "docs", sourceName: "https://git.example/docs.git" };
		mockCanConfigureCatalog = true;
		mockObjectNotificationAccess = { showNotifications: true, showSubscribers: true };

		renderEditor({ defaultLevel: Level.catalog });

		expect(screen.queryByText("forms.catalog-edit-props.tabs.general")).not.toBeNull();
		expect(screen.queryByText("forms.catalog-edit-props.tabs.gitLfs")).not.toBeNull();
		expect(screen.queryByText("notifications.subscriptions.my-subscription")).not.toBeNull();
		expect(screen.queryByText("notifications.subscriptions.subscribers")).not.toBeNull();
		expect(mockCatalogFormBody).toHaveBeenCalledWith(expect.objectContaining({ activeTab: "general" }));
	});
});
