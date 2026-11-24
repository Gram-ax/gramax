import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useMemo } from "react";
import type { HomeLayoutEditScope } from "../utils/homeLayoutTypes";

export const useHomeLayoutBackend = (scope: HomeLayoutEditScope | null) => {
	const api = useApiUrlCreator();
	const workspace = WorkspaceService.current();
	const isCloudWorkspace = Boolean(workspace?.enterpriseCloud?.url);
	const isGesWorkspace = Boolean(PageDataContextService.value.conf.enterprise?.gesUrl);
	return useMemo(() => {
		if (isCloudWorkspace) return api.saveEnterpriseCloudWorkspaceSections();
		if (scope === "global" && isGesWorkspace) return api.saveEnterpriseWorkspaceSections();
		return api.saveWorkspaceSections();
	}, [api, scope, isCloudWorkspace, isGesWorkspace]);
};
