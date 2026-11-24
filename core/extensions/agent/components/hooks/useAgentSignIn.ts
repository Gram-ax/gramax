import resolveModule from "@app/resolveModule/frontend";
import { useRouter } from "@core/Api/useRouter";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { getGesSignInUrl } from "@ext/enterprise/components/SingInOut/utils/getGesSignInUrl";
import { useCallback } from "react";

export const useAgentSignIn = (isGesCloud: boolean) => {
	const router = useRouter();
	const getApiUrlCreator = useGetApiUrlCreator();
	const { isWeb } = usePlatform();
	const { activeGesUrl, enterpriseCloud } = PageDataContextService.value.conf;

	return useCallback(async () => {
		if (isGesCloud) {
			const modalId = ModalToOpenService.addModal(ModalToOpen.GesCloudSignIn, {
				gesCloudUrl: enterpriseCloud.url,
				allowContinueWithoutAccount: false,
				onClose: () => ModalToOpenService.removeModal(modalId),
			});
			return;
		}

		const url = getGesSignInUrl(activeGesUrl, isWeb);
		if (isWeb) {
			window.location.replace(url);
			return;
		}
		await resolveModule("enterpriseLogin")(url, getApiUrlCreator(), router);
	}, [isGesCloud, enterpriseCloud.url, activeGesUrl, isWeb, router, getApiUrlCreator]);
};
