import { useRouter } from "@core/Api/useRouter";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useEffect } from "react";

const STATIC_SITE_COPY_QUERY_PARAM = "copySite";

const QUERY_PARAM_MODALS = {
	inviteMismatch: ModalToOpen.GesCloudInviteMismatch,
	organizationAccessDenied: ModalToOpen.GesCloudOrganizationAccessDenied,
};

const useGesCloudQueryModalsHandler = (isFirstLoad: boolean) => {
	const router = useRouter();
	const { isLogged, conf } = PageDataContextService.value;
	const { isReadOnly } = conf;
	const { url: gesCloudUrl } = conf.enterpriseCloud;

	// biome-ignore lint/correctness/useExhaustiveDependencies: should be called only once
	useEffect(() => {
		if (!isFirstLoad || isReadOnly || !gesCloudUrl) return;

		const query = router.query;
		const modalsToOpen = Object.entries(QUERY_PARAM_MODALS).filter(([param]) => query[param] === "true");
		// Signed out, the parameter stays in the URL.
		const copySiteId = isLogged ? query[STATIC_SITE_COPY_QUERY_PARAM] : undefined;
		if (!modalsToOpen.length && !copySiteId) return;

		for (const [param, modal] of modalsToOpen) {
			const modalId = ModalToOpenService.addModal(modal, {
				onClose: () => ModalToOpenService.removeModal(modalId),
			});
			delete query[param];
		}
		if (copySiteId) {
			const modalId = ModalToOpenService.addModal(ModalToOpen.GesCloudStaticSiteCopy, {
				siteId: copySiteId,
				onClose: () => ModalToOpenService.removeModal(modalId),
			});
			delete query[STATIC_SITE_COPY_QUERY_PARAM];
		}
		router.pushQuery(query);
	}, [isFirstLoad]);
};

export default useGesCloudQueryModalsHandler;
