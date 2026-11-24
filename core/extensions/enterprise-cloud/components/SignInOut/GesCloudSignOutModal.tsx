import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { type UseApiOptions, useApi } from "@core-ui/hooks/useApi";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import GesCloudSignOutWebDescription from "@ext/enterprise-cloud/components/SignInOut/GesCloudSignOutWebDescription";
import type { UnpublishedCatalog } from "@ext/enterprise-cloud/types/UnpublishedCatalog";
import t from "@ext/localization/locale/translate";
import type { ClientWorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@ui-kit/AlertDialog";
import { useState } from "react";

const unpublishedCatalogsUrl = (api: ApiUrlCreator) => api.getGesCloudUnpublishedCatalogsUrl();

const READ_OPTS: UseApiOptions = Object.freeze({ consumeError: true });

interface SignOutEnterpriseProps {
	workspaceConfig: ClientWorkspaceConfig;
	onClose: () => void;
}

const SignOutGesCloud = ({ workspaceConfig, onClose }: SignOutEnterpriseProps) => {
	const [isOpen, setIsOpen] = useState(true);
	const apiUrlCreator = useApiUrlCreator();

	const onOpenChange = (open: boolean) => {
		setIsOpen(open);
		if (!open) onClose();
	};

	const { environment } = usePlatform();
	const isWeb = environment === "web";

	const { data: unpublishedCatalogs, status: unpublishedStatus } = useApi<UnpublishedCatalog[]>({
		url: unpublishedCatalogsUrl,
		opts: READ_OPTS,
		auto: isWeb,
	});
	const hasUnpublished = !!unpublishedCatalogs?.length;

	const removeWorkspace = async () => {
		const modalId = ModalToOpenService.addModal(ModalToOpen.Loading);
		await FetchService.fetch(apiUrlCreator.getLogoutGesCloudUrl(workspaceConfig.path));

		ModalToOpenService.removeModal(modalId);
		onOpenChange(false);

		if (environment === "tauri") await refreshPage();
	};

	return (
		<AlertDialog onOpenChange={onOpenChange} open={isOpen}>
			<AlertDialogContent status={hasUnpublished ? "error" : undefined}>
				<AlertDialogHeader>
					<AlertDialogTitle>{t("enterprise-cloud.sign-out.title")}</AlertDialogTitle>
					{isWeb ? (
						<AlertDialogDescription asChild className="text-left">
							<div>
								<GesCloudSignOutWebDescription
									catalogs={unpublishedCatalogs}
									status={unpublishedStatus}
								/>
							</div>
						</AlertDialogDescription>
					) : (
						<AlertDialogDescription>{t("enterprise-cloud.sign-out.description")}</AlertDialogDescription>
					)}
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel onClick={() => onOpenChange(false)}>{t("cancel")}</AlertDialogCancel>
					<AlertDialogAction
						onClick={() => {
							onOpenChange(false);
							void removeWorkspace();
						}}
						type="button"
						variant="primary"
					>
						{t("exit")}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
};

export default SignOutGesCloud;
