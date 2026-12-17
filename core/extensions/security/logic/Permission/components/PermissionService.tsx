import type { PageProps } from "@components/Pages/models/Pages";
import type ContextService from "@core-ui/ContextServices/ContextService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import { useIsEnterprise } from "@ext/enterprise/utils/useIsEnterprise";
import type IPermission from "@ext/security/logic/Permission/IPermission";
import parsePermissionFromJSON from "@ext/security/logic/Permission/logic/PermissionParser";
import type ClientPermissions from "@ext/security/logic/Permission/model/ClientPermissions";
import type IPermissionMap from "@ext/security/logic/PermissionMap/IPermissionMap";
import parsePermissionMapFromJSON from "@ext/security/logic/PermissionMap/parsePermissionMapFromJSON";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import { createContext, type ReactElement, useContext, useMemo } from "react";

const UserPermissionsContext = createContext<{
	global: IPermission;
	workspace: IPermissionMap;
	catalog: IPermissionMap;
}>(undefined);

class PermissionService implements ContextService {
	Init({ children, pageProps }: { children: ReactElement; pageProps: PageProps }): ReactElement {
		const permissions = useMemo(() => {
			const { global, workspace, catalog }: ClientPermissions = pageProps.context.permissions
				? JSON.parse(pageProps.context.permissions)
				: { global: null, workspace: null, catalog: null };

			return {
				global: global ? parsePermissionFromJSON(global) : null,
				catalog: catalog ? parsePermissionMapFromJSON(catalog) : null,
				workspace: workspace ? parsePermissionMapFromJSON(workspace) : null,
			};
		}, [pageProps.context.permissions]);

		return <UserPermissionsContext.Provider value={permissions}>{children}</UserPermissionsContext.Provider>;
	}

	useCheckPermission(permission: IPermission, workspacePath?: WorkspacePath, catalogName?: string): boolean {
		const { isTauri, isWeb } = usePlatform();
		const isEnterprise = useIsEnterprise();
		const { global, workspace, catalog } = useContext(UserPermissionsContext) ?? {};
		const enterpriseCloud = PageDataContextService.value?.conf?.enterpriseCloud;
		const isGesCloud = Boolean(enterpriseCloud?.enabled && enterpriseCloud?.url);

		if (!isGesCloud && !isEnterprise && (isTauri || isWeb)) return true;

		if (workspacePath && catalogName) return catalog?.enough(extractCatalogName(catalogName), permission);
		if (workspacePath) return workspace?.enough(workspacePath, permission);
		return global?.enough?.(permission);
	}

	useCheckAnyCatalogPermission(permission: IPermission): boolean {
		const { catalog } = useContext(UserPermissionsContext) ?? {};
		return Boolean(catalog?.someEnough(permission));
	}
}

export default new PermissionService();
