import { LeftNavigationTab } from "@components/Layouts/LeftNavigationTabs/LeftNavigationTab";
import IsMacService from "@core-ui/ContextServices/IsMac";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { useLegacyAiAvailable } from "@ext/ai/components/useLegacyAiAvailable";
import { useNotificationPermissions } from "@ext/enterprise/notifications/subscriptions/useNotificationPermissions";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import {
	configureCatalogPermission,
	configureWorkspacePermission,
	editCatalogContentPermission,
	editCatalogPermission,
} from "@ext/security/logic/Permission/Permissions";
import { useIsStorageConnected } from "@ext/storage/logic/utils/useStorage";
import type { MenuContext } from "@gramax/sdk/ui";
import assert from "assert";
import { createContext, type ReactNode, type SetStateAction, useCallback, useContext, useMemo } from "react";

export interface CatalogActionsContextValue {
	catalogName: string;
	sourceName?: string;
	pathName?: string;
	workspaceGesUrl?: string;
	canConfigure: boolean;
	canConfigureCatalog: boolean;
	canManagePersonalSubscription: boolean;
	/** Known in a read-only app too, where the server may still act on the catalog for its editors. */
	canEditContent: boolean;
	/** Known in a read-only app too, where the server may still act on the catalog for workspace administrators. */
	canConfigureWorkspace: boolean;
	hasSource: boolean;
	hasWorkspaceGesUrl: boolean;
	gesCloudEnabled: boolean;
	isAiEnabled: boolean;
	isLegacyAiAvailable: boolean;
	renderDeleteCatalog: boolean;
	isMac: boolean;
	isReadOnly: boolean;
	limitedActions: boolean;
	cloudServiceUrl?: string;
	itemLinks: ItemLink[];
	onToggleTab: (tab: LeftNavigationTab) => void;
	pluginContext: MenuContext;
}

const CatalogActionsContext = createContext<CatalogActionsContextValue | null>(null);

export function useCatalogActionsContext(): CatalogActionsContextValue {
	const context = useContext(CatalogActionsContext);
	assert(context, "useCatalogActionsContext must be used within CatalogActionsProvider");

	return context;
}

interface CatalogActionsProviderProps {
	children: ReactNode;
	itemLinks: ItemLink[];
	currentTab: LeftNavigationTab;
	setCurrentTab: (tab: SetStateAction<LeftNavigationTab>) => void;
	renderDeleteCatalog: boolean;
}

export function CatalogActionsProvider({
	children,
	itemLinks,
	currentTab,
	setCurrentTab,
	renderDeleteCatalog,
}: CatalogActionsProviderProps) {
	const pageData = PageDataContextService.value;
	const workspacePath = WorkspaceService.current()?.path;

	const { catalogName, sourceName, pathName, limitedActions } = useCatalogPropsStore(
		(state) => ({
			catalogName: state.data.name,
			sourceName: state.data.sourceName,
			pathName: state.data?.link?.pathname,
			limitedActions: state.data.behavior.limitedActions,
		}),
		"shallow",
	);

	const isStorageConnected = useIsStorageConnected();
	const canEditCatalog = PermissionService.useCheckPermission(editCatalogPermission, workspacePath);
	const canConfigureNewCatalog = canEditCatalog && !isStorageConnected;
	const canConfigureCatalog = PermissionService.useCheckPermission(
		configureCatalogPermission,
		workspacePath,
		catalogName,
	);
	const canConfigure = canConfigureCatalog || canConfigureNewCatalog;
	const { canManagePersonalSubscription } = useNotificationPermissions(catalogName);
	const canEditContent = PermissionService.useCheckPermission(
		editCatalogContentPermission,
		workspacePath,
		catalogName,
	);
	const canConfigureWorkspace =
		pageData.isLogged &&
		!!workspacePath &&
		!!PermissionService.useCheckPermission(configureWorkspacePermission, workspacePath);

	const currentWorkspace = WorkspaceService.current();
	const workspaceGesUrl = currentWorkspace?.enterprise?.gesUrl;
	const hasSource = !!sourceName;
	const hasWorkspaceGesUrl = !!workspaceGesUrl;
	const gesCloudEnabled = !!pageData.conf.enterpriseCloud.url && pageData.conf.enterpriseCloud.enabled;
	const isArticleExist = !!itemLinks.length;
	const isAiEnabled = pageData.conf.ai.enabled;
	const isLegacyAiAvailable = useLegacyAiAvailable();
	const isMac = IsMacService.value;
	const isReadOnly = pageData.conf.isReadOnly;
	const cloudServiceUrl = pageData.conf.cloudServiceUrl;

	const onToggleTab = useCallback(
		(tab: LeftNavigationTab) => {
			setCurrentTab(tab === currentTab ? LeftNavigationTab.None : tab);
		},
		[currentTab, setCurrentTab],
	);

	const pluginContext: MenuContext = useMemo(
		() => ({
			catalogName,
			sourceName,
			pathName,
			isReadOnly,
			canConfigureCatalog: canConfigure,
			cloudServiceUrl,
			isArticleExist,
			isAiEnabled,
			workspacePath,
		}),
		[
			catalogName,
			sourceName,
			pathName,
			isReadOnly,
			canConfigure,
			cloudServiceUrl,
			isArticleExist,
			isAiEnabled,
			workspacePath,
		],
	);

	const value: CatalogActionsContextValue = {
		catalogName,
		sourceName,
		pathName,
		workspaceGesUrl,
		canConfigure,
		canConfigureCatalog,
		canManagePersonalSubscription,
		canEditContent,
		canConfigureWorkspace,
		hasSource,
		hasWorkspaceGesUrl,
		gesCloudEnabled,
		isAiEnabled,
		isLegacyAiAvailable,
		renderDeleteCatalog,
		isMac,
		isReadOnly,
		limitedActions,
		cloudServiceUrl,
		itemLinks,
		onToggleTab,
		pluginContext,
	};

	return <CatalogActionsContext.Provider value={value}>{children}</CatalogActionsContext.Provider>;
}
