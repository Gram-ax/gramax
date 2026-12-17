import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { getResourceId } from "@ext/enterprise/components/RepositoryPermission/getResourceId";
import { useIsEnterprise } from "@ext/enterprise/utils/useIsEnterprise";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";

export const useCatalogResource = () => {
	const page = PageDataContextService.value;
	const workspace = WorkspaceService.current();
	const sourceDatas = SourceDataService.value;
	const catalog = useCatalogPropsStore((state) => state.data);
	const isEnterprise = useIsEnterprise();
	const { enabled, url: cloudUrl } = page.conf.enterpriseCloud;
	const isCloud = Boolean(enabled && cloudUrl);
	const gesUrl = workspace?.enterprise?.gesUrl;
	const token = gesUrl ? getEnterpriseSourceData(sourceDatas ?? [], gesUrl)?.token : undefined;
	const pathName = catalog?.link?.pathname;
	const sourceName = catalog?.sourceName;
	const catalogName = catalog?.name;

	return {
		catalog,
		email: page.user?.info?.mail,
		gesUrl,
		isCloud,
		isEnterprise,
		isOpenSource: !isEnterprise && !isCloud,
		page,
		resourceId: pathName && sourceName && catalogName ? getResourceId(pathName, sourceName, catalogName) : null,
		token,
		workspace,
	};
};
