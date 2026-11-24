import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { getClientServerUrl } from "@ext/enterprise/utils/availableCatalogsServer";
import { useEffect } from "react";
import { useAvailableCatalogsStore } from "./availableCatalogsStore";

/** Returns whether the available catalogs are still on their way, so the page can hold back what they may replace. */
export const useLoadAvailableCatalogs = (): boolean => {
	const { enterpriseCloud } = PageDataContextService.value.conf;
	const serverUrl = getClientServerUrl(enterpriseCloud, WorkspaceService.current()?.enterprise?.gesUrl)?.url;
	const getApiUrlCreator = useGetApiUrlCreator();
	const load = useAvailableCatalogsStore((state) => state.load);
	const status = useAvailableCatalogsStore((state) => state.status);

	useEffect(() => {
		const apiUrlCreator = getApiUrlCreator();
		if (serverUrl) void load(apiUrlCreator);
	}, [serverUrl, load, getApiUrlCreator]);

	return Boolean(serverUrl) && (status === "idle" || status === "loading");
};
