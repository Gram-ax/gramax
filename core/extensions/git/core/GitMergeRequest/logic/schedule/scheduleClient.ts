import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { getResourceId } from "@ext/enterprise/components/RepositoryPermission/getResourceId";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import { useMemo } from "react";

export interface ScheduleClient {
	gesUrl: string;
	api: EnterpriseApi;
	token: string;
	/** `group/name` of the catalog's repository: the server knows a catalog by it. */
	resourceId: string;
}

/**
 * The enterprise server with the user's token for this catalog, or nothing: no server, no sign-in to it, or a catalog
 * without a repository. Whether the module is on, the server tells by answering `schedule/get` at all. A hook: all of
 * it comes from React context, so it is read while rendering and handed to the actions that run later.
 */
export const useScheduleClient = (): ScheduleClient | null => {
	const gesUrl = PageDataContextService.value?.conf?.enterprise?.gesUrl;
	const sources = SourceDataService.value;
	const token = gesUrl ? getEnterpriseSourceData(sources, gesUrl)?.token : undefined;
	const { catalogName, sourceName, pathName } = useCatalogPropsStore(
		(state) => ({
			catalogName: state.data?.name,
			sourceName: state.data?.sourceName,
			pathName: state.data?.link?.pathname,
		}),
		"shallow",
	);
	const resourceId = catalogName && sourceName && pathName ? getResourceId(pathName, sourceName, catalogName) : null;
	return useMemo(
		() => (gesUrl && token && resourceId ? { gesUrl, api: new EnterpriseApi(gesUrl), token, resourceId } : null),
		[gesUrl, token, resourceId],
	);
};
