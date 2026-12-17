import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import { configureWorkspacePermission } from "@ext/security/logic/Permission/Permissions";
import { useEnabledToolsState } from "./useWorkspaceToolsStore";

// Mirrors the command: a read-only app reloads on its server, for workspace administrators only. Not the page's
// `isReadOnly`: web and desktop reload anyone's own copy, in a catalog they only read too.
export const reloadsFor = (isReadOnlyApp: boolean, canConfigureWorkspace: boolean): boolean =>
	!isReadOnlyApp || canConfigureWorkspace;

export const useCanReload = (): boolean => {
	const { isDocportal } = usePlatform();
	const isLogged = Boolean(PageDataContextService.value?.isLogged);
	const workspacePath = WorkspaceService.current()?.path;
	const toolsCatalog = useEnabledToolsState()?.catalogName;
	const canConfigure = PermissionService.useCheckPermission(configureWorkspacePermission, workspacePath);
	return reloadsFor(isDocportal, isLogged && !!workspacePath && !!toolsCatalog && !!canConfigure);
};
