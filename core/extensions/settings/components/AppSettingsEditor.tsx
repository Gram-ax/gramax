import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { useAgentChatVisibility } from "@ext/agent/components/hooks/useAgentChatVisibility";
import CatalogPropsEditorBody, {
	type CatalogEditorTab,
} from "@ext/catalog/actions/propsEditor/components/CatalogPropsEditorBody";
import {
	type SettingsTab as CatalogSettingsTab,
	SettingsTabs as CatalogSettingsTabs,
	GitSettingsTabs,
	PortalSettingsTabs,
} from "@ext/catalog/actions/propsEditor/components/Sections";
import type { CatalogSettingsModalProps } from "@ext/catalog/actions/propsEditor/logic/createFormSchema";
import {
	CATALOG_SEARCH_SETTINGS,
	isCatalogSettingSearchable,
} from "@ext/catalog/actions/settings/logic/catalogSettingsRegistry";
import { hasPortalSettings } from "@ext/enterprise/feedback/logic/portalSettings";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import {
	isObjectNotificationTab,
	objectNotificationTabs,
	useObjectNotificationAccess,
} from "@ext/enterprise/notifications/subscriptions/objectNotificationsTab";
import t from "@ext/localization/locale/translate";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import { configureCatalogPermission, editCatalogPermission } from "@ext/security/logic/Permission/Permissions";
import {
	AppSettingsSidebarTabsRenderer,
	type SidebarButtonItem,
	type SidebarItem,
} from "@ext/settings/components/AppSettingsSidebarTabsRenderer";
import { WithSettingsSearch } from "@ext/settings/components/SettingsSearchSection";
import { useSidebarSettingsSearch } from "@ext/settings/components/useSidebarSettingsSearch";
import { APP_SETTINGS } from "@ext/settings/logic/appSettingsRegistry";
import { Level } from "@ext/settings/logic/settings";
import {
	currentFeatureTarget,
	type DefinedFeatures,
	FeatureTarget,
	feature as isFeatureEnabled,
} from "@ext/toggleFeatures/features";
import { useReloadOnFeatureChange } from "@ext/toggleFeatures/logic/useReloadOnFeatureChange";
import { useVisibleFeatures } from "@ext/toggleFeatures/logic/useVisibleFeatures";
import EditWorkspaceFormBody, {
	WORKSPACE_TABS,
	type WorkspaceTab,
} from "@ext/workspace/components/EditWorkspaceFormBody";
import { WORKSPACE_SETTINGS } from "@ext/workspace/logic/workspaceSettingsRegistry";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import type { IconCode } from "@ui-kit/Icon";
import { SettingsWindow } from "@ui-kit/SettingsWindow";
import { SidebarGroupLabel } from "@ui-kit/Sidebar";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { AppSettingsTab } from "../logic/formSchema";
import { SettingsDirtyProvider } from "./SettingsDirtyContext";
import { ContentCompareSection } from "./sections/ContentCompareSection";
import DiagnosticsSection from "./sections/DiagnosticsSection";
import ExperimentalSection from "./sections/ExperimentalSection";
import GeneralSection from "./sections/GeneralSection";
import KeysAndPasswordsSection from "./sections/KeysAndPasswordsSection";
import NotificationChannelsSection from "./sections/NotificationChannelsSection";
import ServicesSection, { useVisibleServiceKeys } from "./sections/ServicesSection";
import UpdatesSection from "./sections/UpdatesSection";
import settingsLevelHeader from "./settingsLevelHeader";
import { useAppSettingsEditorForm } from "./useAppSettingsEditorForm";

export interface AppSettingsEditorProps {
	defaultLevel?: Level;
	defaultAppTab?: AppSettingsTab;
	defaultCatalogTab?: CatalogEditorTab;
	/** Workspace the Workspace level edits. Defaults to the active one. */
	workspacePath?: WorkspacePath;
	onClose?: () => void;
	/** Forwarded to the catalog body — callers like CatalogExistsError react to a successful catalog save. */
	onCatalogSubmit?: CatalogSettingsModalProps["onSubmit"];
	/** Extra DialogContent attributes. */
	modalContentProps?: Record<string, unknown>;
}

type AppTabLabel =
	| "notifications"
	| "general"
	| "services"
	| "diagnostics"
	| "experimental-features"
	| "updates"
	| "editor"
	| "content-compare"
	| "keys-passwords"
	| "ai-agent";

export type AppTab = SidebarItem & {
	label: AppTabLabel;
	platforms?: FeatureTarget;
	features?: DefinedFeatures[];
	children?: (SidebarButtonItem & { label: AppTabLabel })[];
};

const APP_TABS: AppTab[] = [
	{ type: "button", key: "general", icon: "settings", label: "general" },
	{
		type: "button",
		key: "notifications",
		icon: "bell-dot",
		label: "notifications",
		platforms: FeatureTarget.desktop | FeatureTarget.web,
	},
	{ type: "button", key: "services", icon: "server", label: "services" },
	{
		type: "button",
		key: "ai-agent",
		icon: "bot",
		label: "ai-agent",
		children: [{ type: "button", key: "keys-passwords", icon: "key-round", label: "keys-passwords" }],
	},
	{
		type: "button",
		key: "updates",
		icon: "refresh-ccw",
		label: "updates",
		platforms: FeatureTarget.desktop,
	},
	{
		type: "button",
		key: "diagnostics",
		icon: "activity",
		label: "diagnostics",
	},
	{
		type: "button",
		key: "experimental-features",
		icon: "code",
		label: "experimental-features",
	},
	{ type: "title", key: "editor", label: "editor" },
	{
		type: "button",
		key: "contentCompare",
		icon: "diff",
		label: "content-compare",
	},
];

const AppSettingsEditor = ({
	defaultLevel = Level.app,
	defaultCatalogTab = "general",
	defaultAppTab,
	workspacePath,
	onClose,
	onCatalogSubmit,
	modalContentProps,
}: AppSettingsEditorProps) => {
	const currentWorkspace = WorkspaceService.current();
	const hasNotificationClient = useNotificationCenterStore((s) => s.client !== null);
	const canEditWorkspaceCatalogs = PermissionService.useCheckPermission(
		editCatalogPermission,
		currentWorkspace?.path,
	);
	const canEditAnyCatalog = PermissionService.useCheckAnyCatalogPermission(editCatalogPermission);
	const canManageChannels =
		hasNotificationClient &&
		!!currentWorkspace?.enterprise?.gesUrl &&
		(canEditWorkspaceCatalogs || canEditAnyCatalog);
	const workspaces = WorkspaceService.workspaces();
	// The switcher opens this modal for any workspace, not only the active one.
	// An unknown path is an error, not a reason to silently edit the active workspace.
	const workspace = useMemo(() => {
		if (!workspacePath) return currentWorkspace;
		return workspaces.find((w) => w.path === workspacePath) ?? null;
	}, [workspacePath, workspaces, currentWorkspace]);
	const { showToggle: isAgentAvailable } = useAgentChatVisibility();
	const catalogProps = useCatalogPropsStore((state) => state.data);
	const hasCatalog = !!catalogProps;
	const sourceName = useCatalogPropsStore((state) => state.data?.sourceName);
	const hasGitSource = !!sourceName;
	// GES-managed workspaces are configured through the GES admin panel
	// (see SwitchWorkspace), so the local Workspace level is unavailable.
	const isGesWorkspace = !!workspace?.enterprise?.gesUrl;
	const isGesCloudWorkspace = !!workspace?.enterpriseCloud?.url;
	const hasPortalTab = hasPortalSettings(workspace?.enterprise);
	const canEditWorkspace = !!workspace && !isGesWorkspace && !isGesCloudWorkspace;

	const resolveInitialLevel = useCallback(
		(next: Level): Level => {
			if (next === Level.workspace && !canEditWorkspace) return Level.app;
			if (next === Level.catalog && !hasCatalog) return Level.app;
			return next;
		},
		[canEditWorkspace, hasCatalog],
	);

	const [level] = useState<Level>(() => resolveInitialLevel(defaultLevel));
	const [selectedAppTab, setAppActiveTab] = useState<AppSettingsTab>(defaultAppTab ?? "general");
	const appActiveTab = selectedAppTab === "notifications" && !canManageChannels ? "general" : selectedAppTab;
	const [workspaceActiveTab, setWorkspaceActiveTab] = useState<WorkspaceTab>("general");
	const { showNotifications: showObjectNotifications, showSubscribers } = useObjectNotificationAccess();
	const canConfigureCatalog =
		!PageDataContextService.value.conf.isReadOnly &&
		(PermissionService.useCheckPermission(configureCatalogPermission, currentWorkspace?.path, catalogProps?.name) ||
			(canEditWorkspaceCatalogs && !hasGitSource));
	const showGitTabs = canConfigureCatalog && hasGitSource;
	const showPortalTab = canConfigureCatalog && hasPortalTab;
	const [selectedCatalogTab, setCatalogActiveTab] = useState(defaultCatalogTab);
	let catalogActiveTab = selectedCatalogTab;
	if (!canConfigureCatalog && !isObjectNotificationTab(catalogActiveTab) && showObjectNotifications)
		catalogActiveTab = "notifications";
	else if (isObjectNotificationTab(catalogActiveTab) && !showObjectNotifications) catalogActiveTab = "general";
	else if (catalogActiveTab === "notificationSubscribers" && !showSubscribers) catalogActiveTab = "notifications";

	useEffect(() => {
		if (!showGitTabs && catalogActiveTab in GitSettingsTabs)
			setCatalogActiveTab(canConfigureCatalog ? "general" : "notifications");
		if (!showPortalTab && catalogActiveTab in PortalSettingsTabs)
			setCatalogActiveTab(canConfigureCatalog ? "general" : "notifications");
	}, [showGitTabs, showPortalTab, canConfigureCatalog, catalogActiveTab]);

	const visibleFeatures = useVisibleFeatures();
	useReloadOnFeatureChange();

	const editor = useAppSettingsEditorForm({ onClose });
	const {
		confirmationDialog,
		dirtyContextValue,
		form,
		onCloseHandler,
		onDialogOpenChange,
		open,
		renderAppForm,
		isDiagnosticsAvailable,
		agentSecrets,
	} = editor;

	const header = useMemo(() => settingsLevelHeader(level), [level]);

	const renderSection = () => {
		switch (appActiveTab) {
			case "notifications":
				return <NotificationChannelsSection />;
			case "general":
				return <GeneralSection />;
			case "services":
				return <ServicesSection showReset />;
			case "keys-passwords":
				return <KeysAndPasswordsSection agentSecrets={agentSecrets} />;
			case "updates":
				return <UpdatesSection onClose={onCloseHandler} />;
			case "diagnostics":
				return <DiagnosticsSection />;
			case "experimental-features":
				return <ExperimentalSection />;
			case "contentCompare":
				return <ContentCompareSection form={form} />;
		}
	};

	const visibleAppTabs = useMemo(
		() =>
			APP_TABS.filter(
				(tab) =>
					(tab.platforms === undefined || (tab.platforms & currentFeatureTarget()) !== 0) &&
					(tab.features === undefined || tab.features.every(isFeatureEnabled)),
			)
				.filter((tab) => tab.key !== "notifications" || canManageChannels)
				.filter((tab) => tab.key !== "diagnostics" || isDiagnosticsAvailable())
				.filter((tab) => tab.key !== "ai-agent" || isAgentAvailable)
				// Nothing to toggle — the tab would open an empty section.
				.filter((tab) => tab.key !== "experimental-features" || visibleFeatures.length > 0),
		[canManageChannels, isDiagnosticsAvailable, isAgentAvailable, visibleFeatures.length],
	);

	useEffect(() => {
		const isVisible = visibleAppTabs.some(
			(tab) => tab.key === appActiveTab || tab.children?.some((child) => child.key === appActiveTab),
		);
		if (!isVisible) setAppActiveTab("general");
	}, [appActiveTab, visibleAppTabs]);

	const appTabItems = useMemo<SidebarItem[]>(
		() =>
			visibleAppTabs.map(({ platforms: _platforms, features: _features, ...tab }) => ({
				...tab,
				label: t(`app-settings.tabs.${tab.label}` as const),
				children: tab.children?.map((child) => ({
					...child,
					label: t(`app-settings.tabs.${child.label}` as const),
				})),
			})),
		[visibleAppTabs],
	);

	const workspaceTabItems = useMemo<SidebarItem[]>(
		() =>
			(
				Object.entries(WORKSPACE_TABS) as [WorkspaceTab, (typeof WORKSPACE_TABS)[keyof typeof WORKSPACE_TABS]][]
			).map(([_, tab]) => ({
				type: tab.type,
				key: tab.key,
				icon: tab.icon,
				label: t(tab.label as Parameters<typeof t>[0]),
			})),
		[],
	);

	const catalogTabItems = useMemo<SidebarItem[]>(
		() => [
			...(canConfigureCatalog
				? Object.entries({ ...CatalogSettingsTabs, ...(hasPortalTab && PortalSettingsTabs) }).map(
						([key, tab]) => ({
							type: tab.type,
							key: tab.key,
							icon: tab.icon as IconCode,
							label: t(`forms.catalog-edit-props.tabs.${key as CatalogSettingsTab}`),
						}),
					)
				: []),
			...(showObjectNotifications ? objectNotificationTabs(showSubscribers) : []),
		],
		[canConfigureCatalog, hasPortalTab, showObjectNotifications, showSubscribers],
	);

	const gitTabItems = useMemo<SidebarItem[]>(
		() =>
			Object.entries(GitSettingsTabs).map(([key, tab]) => ({
				type: tab.type,
				key: tab.key,
				icon: tab.icon as IconCode,
				label: t(`forms.catalog-edit-props.tabs.${key as CatalogSettingsTab}`),
			})),
		[],
	);

	const visibleServiceKeys = useVisibleServiceKeys();
	const isAppSettingAvailable = useCallback(
		(id: string) =>
			!id.startsWith("services.") || visibleServiceKeys.some((key) => id === `services.${key}.endpoint`),
		[visibleServiceKeys],
	);
	const hasWorkspacePath = !!workspace?.path;
	const isWorkspaceSettingAvailable = useCallback(
		(id: string) => {
			if (WORKSPACE_SETTINGS[id]?.location === "appearance") return hasWorkspacePath;
			if (id.startsWith("settings.services."))
				return visibleServiceKeys.some((key) => id === `settings.services.${key}.endpoint`);
			return true;
		},
		[hasWorkspacePath, visibleServiceKeys],
	);
	const catalogSearchTabItems = useMemo(
		() => [...catalogTabItems, ...(showGitTabs ? gitTabItems : [])],
		[catalogTabItems, gitTabItems, showGitTabs],
	);
	const appSearch = useSidebarSettingsSearch<AppSettingsTab>({
		definitions: APP_SETTINGS,
		tabItems: appTabItems,
		openTab: setAppActiveTab,
		isAvailable: isAppSettingAvailable,
	});
	const workspaceSearch = useSidebarSettingsSearch<WorkspaceTab>({
		definitions: WORKSPACE_SETTINGS,
		tabItems: workspaceTabItems,
		openTab: setWorkspaceActiveTab,
		isAvailable: isWorkspaceSettingAvailable,
	});
	const catalogSearch = useSidebarSettingsSearch<CatalogEditorTab>({
		definitions: CATALOG_SEARCH_SETTINGS,
		tabItems: catalogSearchTabItems,
		openTab: setCatalogActiveTab,
		isAvailable: isCatalogSettingSearchable,
	});
	const search = { [Level.app]: appSearch, [Level.workspace]: workspaceSearch, [Level.catalog]: catalogSearch }[
		level
	];
	const activeSidebarTab = (tab: string) => (search?.isSearching ? "" : tab);

	const sidebarTabs = (() => {
		if (level === Level.app)
			return (
				<AppSettingsSidebarTabsRenderer
					active={activeSidebarTab(appActiveTab)}
					items={appTabItems}
					onChange={(key) => setAppActiveTab(key as AppSettingsTab)}
				/>
			);
		if (level === Level.workspace)
			return (
				<AppSettingsSidebarTabsRenderer
					active={activeSidebarTab(workspaceActiveTab)}
					items={workspaceTabItems}
					onChange={(key) => setWorkspaceActiveTab(key as WorkspaceTab)}
				/>
			);
		if (level === Level.catalog)
			return (
				<>
					<AppSettingsSidebarTabsRenderer
						active={activeSidebarTab(catalogActiveTab)}
						items={catalogTabItems}
						onChange={(key) => setCatalogActiveTab(key as CatalogEditorTab)}
					/>
					{showGitTabs && (
						<>
							<SidebarGroupLabel>{t("forms.catalog-edit-props.sidebar.git")}</SidebarGroupLabel>
							<AppSettingsSidebarTabsRenderer
								active={activeSidebarTab(catalogActiveTab)}
								items={gitTabItems}
								onChange={(key) => setCatalogActiveTab(key as CatalogEditorTab)}
							/>
						</>
					)}
				</>
			);
		return null;
	})();

	const mainContent = (() => {
		if (level === Level.app)
			return appActiveTab === "notifications" ? renderSection() : renderAppForm(renderSection());
		if (level === Level.workspace && workspace) {
			return (
				<EditWorkspaceFormBody
					activeTab={workspaceActiveTab}
					key={workspace.path}
					onClose={onCloseHandler}
					workspace={workspace}
				/>
			);
		}
		if (level === Level.catalog) {
			return (
				<CatalogPropsEditorBody
					activeTab={catalogActiveTab}
					onActiveTabChange={setCatalogActiveTab}
					onClose={onCloseHandler}
					onSubmit={onCatalogSubmit}
				/>
			);
		}
		return null;
	})();

	return (
		<SettingsWindow
			confirmationDialog={confirmationDialog}
			mainContent={
				<SettingsDirtyProvider value={dirtyContextValue}>
					{search ? <WithSettingsSearch search={search}>{mainContent}</WithSettingsSearch> : mainContent}
				</SettingsDirtyProvider>
			}
			modalContentProps={modalContentProps}
			onClose={onCloseHandler}
			onDialogOpenChange={onDialogOpenChange}
			open={open}
			search={search}
			sidebarTabs={sidebarTabs}
			startOnPage={
				(level === Level.app && !!defaultAppTab) ||
				(level === Level.catalog && isObjectNotificationTab(defaultCatalogTab))
			}
			title={header.title}
		/>
	);
};

export default AppSettingsEditor;
