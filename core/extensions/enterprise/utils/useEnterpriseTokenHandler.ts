import type { SyncWorkspaceResult } from "@app/commands/enterpriseCloud/syncWorkspace";
import useCloneLanding from "@components/HomePage/hooks/useCloneLanding";
import { useHomepageLayoutStore } from "@components/HomePage/store/homepageLayoutStore";
import { clearTextBlockResources } from "@components/HomePage/widgets/content/useTextBlockResources";
import type { Router } from "@core/Api/Router";
import { useRouter } from "@core/Api/useRouter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import { getGesSignInReturnPath } from "@ext/enterprise/components/SingInOut/utils/getGesSignInUrl";
import { rememberGesCloneReturn } from "@ext/enterprise/utils/gesCloneReturn";
import initEnterprise from "@ext/enterprise/utils/initEnterprise";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import initEnterpriseCloud from "@ext/enterprise-cloud/utils/initEnterpriseCloud";
import { needsGesCloudWorkspaceInit } from "@ext/enterprise-cloud/utils/needsGesCloudWorkspaceInit";
import { useEffect } from "react";

const initEnterpriseCloudIfSignedIn = async (gesCloudUrl: string, router: Router, apiUrlCreator: ApiUrlCreator) => {
	const user = await new GesCloudApi(gesCloudUrl).getUser();
	if (user) await initEnterpriseCloud(router, apiUrlCreator);
};

const syncEnterpriseCloudWorkspace = async (router: Router, apiUrlCreator: ApiUrlCreator) => {
	const res = await FetchService.fetch<SyncWorkspaceResult>(apiUrlCreator.getSyncGesCloudWorkspaceUrl());
	if (!res.ok) return;

	const result = await res.json();
	if (result === "removed") await initEnterpriseCloud(router, apiUrlCreator);
	if (result === "tokenUpdated") await SourceDataService.reload();
	if (result === "workspaceUpdated") {
		clearTextBlockResources();
		await SourceDataService.reload();
		refreshPage();
	}
};

const useEnterpriseTokenHandler = (isFirstLoad: boolean) => {
	const router = useRouter();
	const apiUrlCreator = useApiUrlCreator();
	const landOnClone = useCloneLanding();
	const { isReadOnly } = PageDataContextService.value.conf;

	const { isWeb } = usePlatform();
	const { url: gesCloudUrl, enabled: isGesCloudEnabled } = PageDataContextService.value.conf.enterpriseCloud;
	const isGesCloudActive = Boolean(gesCloudUrl && isGesCloudEnabled);
	const shouldInitGesCloud = needsGesCloudWorkspaceInit(isGesCloudActive, WorkspaceService.workspaces());

	// biome-ignore lint/correctness/useExhaustiveDependencies: its ok
	useEffect(() => {
		const oneTimeCode = router.query.oneTimeCode;

		if (isFirstLoad && !isReadOnly) {
			// The code is single-use, and a Cloud sync may refresh the page while the GES sign-in is still running.
			if (oneTimeCode) {
				const returnPath = getGesSignInReturnPath(window.location.href);
				void initEnterprise(
					apiUrlCreator.getAddEnterpriseWorkspaceUrl(oneTimeCode),
					apiUrlCreator.getCloneEnterpriseCatalogsUrl(),
					returnPath,
					{ skipRefresh: true },
				).then((result) => {
					if (result?.cloningTargetName) {
						if (isWeb) rememberGesCloneReturn(result.cloningTargetName, returnPath);
						return landOnClone(
							result.cloningTargetName,
							() => void router.pushPath("/", undefined, { replace: true }),
							{ replace: true },
						);
					}
					return router.pushPath(result ? returnPath : "/", undefined, {
						replace: true,
					});
				});
			} else if (shouldInitGesCloud) {
				void initEnterpriseCloudIfSignedIn(gesCloudUrl, router, apiUrlCreator);
			} else if (isWeb && isGesCloudActive) {
				const { setCloudSyncing } = useHomepageLayoutStore.getState();
				setCloudSyncing(true);
				void syncEnterpriseCloudWorkspace(router, apiUrlCreator).finally(() => setCloudSyncing(false));
			}
		}
	}, [isFirstLoad]);
};

export default useEnterpriseTokenHandler;
