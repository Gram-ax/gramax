import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import {
	configureCatalogPermission,
	configureWorkspacePermission,
	editCatalogPermission,
} from "@ext/security/logic/Permission/Permissions";

export const useNotificationPermissions = (catalogName: string | undefined) => {
	const { isWeb, isTauri } = usePlatform();
	const workspace = WorkspaceService.current();
	const canEdit = PermissionService.useCheckPermission(editCatalogPermission, workspace?.path, catalogName);
	const configureWorkspace = PermissionService.useCheckPermission(configureWorkspacePermission, workspace?.path);
	const configureCatalogs = PermissionService.useCheckPermission(configureCatalogPermission, workspace?.path);
	const configureCatalog = PermissionService.useCheckPermission(
		configureCatalogPermission,
		workspace?.path,
		catalogName,
	);
	const enabled = (isWeb || isTauri) && !!catalogName && !!workspace?.enterprise?.gesUrl;
	const canEditCatalog = configureWorkspace || configureCatalogs || configureCatalog || canEdit;
	return {
		canManageSubscribers: enabled && canEditCatalog,
		canManagePersonalSubscription: enabled && canEditCatalog,
	};
};
