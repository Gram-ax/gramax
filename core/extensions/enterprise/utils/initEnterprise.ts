import type { CloneCatalogsResult } from "@app/commands/enterprise/cloneCatalogs";
import FetchService from "@core-ui/ApiServices/FetchService";
import type Url from "@core-ui/ApiServices/Types/Url";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import type UserSettings from "@ext/enterprise/types/UserSettings";

const initEnterprise = async (
	addWorkspaceUrl: Url,
	cloneCatalogsUrl: Url,
	redirectOnClone?: string,
	options?: { skipRefresh?: boolean },
): Promise<({ userSettings: UserSettings } & CloneCatalogsResult) | undefined> => {
	const id = ModalToOpenService.addModal(ModalToOpen.Loading);
	const res = await FetchService.fetch<UserSettings>(addWorkspaceUrl);
	if (!res.ok) {
		ModalToOpenService.removeModal(id);
		return;
	}
	const userSettings = await res.json();
	SourceDataService.value = [userSettings.source];
	const cloneRes = await FetchService.fetch<CloneCatalogsResult>(
		cloneCatalogsUrl,
		JSON.stringify({ ...userSettings, redirectOnClone }),
	);
	const cloneResult = cloneRes.ok ? await cloneRes.json() : undefined;
	ModalToOpenService.removeModal(id);
	if (!options?.skipRefresh) refreshPage();
	return { userSettings, cloningTargetName: cloneResult?.cloningTargetName ?? null };
};

export default initEnterprise;
