import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { getClientServerUrl } from "@ext/enterprise/utils/availableCatalogsServer";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";

export const useAvailableCatalogsContext = (): string | undefined => {
	const context = PageDataContextService.value;
	const workspace = WorkspaceService.current();
	const sourceDatas = SourceDataService.value;
	const server = getClientServerUrl(context.conf.enterpriseCloud, workspace?.enterprise?.gesUrl);
	if (!server) return;
	const account = server.isCloud
		? context.user.info?.mail
		: getEnterpriseSourceData(sourceDatas ?? [], server.url)?.token;
	if (server.isCloud ? !context.isLogged : !account) return;
	return JSON.stringify([server.isCloud, server.url, workspace?.path, context.isLogged, account]);
};
