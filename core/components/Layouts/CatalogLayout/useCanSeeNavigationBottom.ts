import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import {
	configureCatalogPermission,
	configureWorkspacePermission,
	editCatalogContentPermission,
	readPermission,
} from "@ext/security/logic/Permission/Permissions";
import { useIsStorageConnected } from "@ext/storage/logic/utils/useStorage";

const useNavigationBottomContext = () => {
	const { catalogName, sourceName, resolvedVersion, repositoryError } = useCatalogPropsStore(
		(state) => ({
			catalogName: state.data?.name,
			sourceName: state.data?.sourceName,
			resolvedVersion: state.data?.resolvedVersion,
			repositoryError: state.data?.repositoryError,
		}),
		"shallow",
	);
	const workspacePath = WorkspaceService.current()?.path;
	const { isDocportal, isStatic, isStaticCli } = usePlatform();
	const canConfigureWorkspace = PermissionService.useCheckPermission(configureWorkspacePermission, workspacePath);
	const canConfigureWorkspaceCatalogs = PermissionService.useCheckPermission(
		configureCatalogPermission,
		workspacePath,
	);
	const canConfigureCurrentCatalog = PermissionService.useCheckPermission(
		configureCatalogPermission,
		workspacePath,
		catalogName,
	);
	const canEditContentCatalog = PermissionService.useCheckPermission(
		editCatalogContentPermission,
		workspacePath,
		catalogName,
	);
	const canReadContentCatalog = PermissionService.useCheckPermission(readPermission, workspacePath, catalogName);
	const isEligible = !!catalogName && !isStatic && !isStaticCli && !resolvedVersion;
	const canConfigureWorkspaceLevel = canConfigureWorkspace || canConfigureWorkspaceCatalogs;

	return {
		isEligible,
		isDocportal,
		canConfigureWorkspaceLevel,
		canConfigureCurrentCatalog,
		canSeeEditorControls: !isDocportal && (canEditContentCatalog || canReadContentCatalog || !sourceName),
		repositoryError,
	};
};

export const useCanSeeNavigationBottom = () => {
	const { isEligible, isDocportal, canConfigureWorkspaceLevel, canSeeEditorControls } = useNavigationBottomContext();
	return isEligible && ((isDocportal && canConfigureWorkspaceLevel) || canSeeEditorControls);
};

export const useCanSeeCatalogSync = () => {
	const { isEligible, isDocportal, canConfigureCurrentCatalog, repositoryError } = useNavigationBottomContext();
	const isStorageConnected = useIsStorageConnected();
	return isEligible && isDocportal && canConfigureCurrentCatalog && isStorageConnected && !repositoryError;
};
