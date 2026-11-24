import { useRouter } from "@core/Api/useRouter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import type { Admin } from "@ext/enterprise/components/admin/Admin";
import { EnterpriseAuthResult } from "@ext/enterprise/types/EnterpriseAuthResult";
import { type AdminLink, hasAdminLink, parseAdminLink, withoutAdminLink } from "@ext/enterprise/utils/adminLink";
import { fetchEnterpriseWorkspaceEdit } from "@ext/enterprise/utils/useEditEnterpriseWorkspace";
import { type ComponentProps, useEffect } from "react";

const openAdminIfPermitted = async (
	link: AdminLink,
	gesUrl: string,
	workspacePath: string,
	apiUrlCreator: ApiUrlCreator,
) => {
	const access = await fetchEnterpriseWorkspaceEdit(workspacePath, apiUrlCreator);
	if (access !== EnterpriseAuthResult.Permitted) return;

	const modalId = ModalToOpenService.addModal<ComponentProps<typeof Admin>>(ModalToOpen.GesAdmin, {
		gesUrl,
		link,
		onClose: () => ModalToOpenService.removeModal(modalId),
	});
};

const useAdminLinkHandler = (isFirstLoad: boolean) => {
	const router = useRouter();
	const apiUrlCreator = useApiUrlCreator();
	const workspace = WorkspaceService.current();
	const { isReadOnly } = PageDataContextService.value.conf;

	// biome-ignore lint/correctness/useExhaustiveDependencies: the link is consumed once, on first load
	useEffect(() => {
		if (!isFirstLoad || !hasAdminLink(router.query)) return;

		const link = parseAdminLink(router.query);
		void router.pushPath(router.path, withoutAdminLink(router.query), { replace: true });

		const gesUrl = workspace?.enterprise?.gesUrl;
		if (!link || isReadOnly || !gesUrl) return;
		void openAdminIfPermitted(link, gesUrl, workspace.path, apiUrlCreator);
	}, [isFirstLoad]);
};

export default useAdminLinkHandler;
