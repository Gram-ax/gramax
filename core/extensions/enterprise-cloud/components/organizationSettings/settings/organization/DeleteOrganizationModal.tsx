import { type GesErrorCode, toGesErrorCode } from "@ext/enterprise/errors/GesError";
import { getGesErrorDescription, getGesErrorTitle } from "@ext/enterprise/errors/getGesErrorText";
import type { DeleteOrganizationResponse, GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import t from "@ext/localization/locale/translate";
import { Alert, AlertDescription, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogIcon,
	AlertDialogTitle,
} from "@ui-kit/AlertDialog";
import { Icon } from "@ui-kit/Icon";
import { useCallback, useState } from "react";

type DeleteOrganizationErrorCode =
	| "last-owned-organization"
	| "active-paid-subscription"
	| "legal-entity-organization"
	| "pending-payment-exists";

const DELETE_ORGANIZATION_ERROR_CODES = new Set<GesErrorCode>([
	"last-owned-organization",
	"active-paid-subscription",
	"legal-entity-organization",
	"pending-payment-exists",
]);

const isDeleteOrganizationErrorCode = (code: GesErrorCode): code is DeleteOrganizationErrorCode =>
	DELETE_ORGANIZATION_ERROR_CODES.has(code);

export interface DeleteOrganizationModalProps {
	organizationName: string;
	gesCloudApi: GesCloudApi;
	gesCloudUrl: string;
	onClose: () => void;
	onDeleted: (next: DeleteOrganizationResponse) => Promise<void> | void;
}

export const DeleteOrganizationModal = ({
	organizationName,
	gesCloudApi,
	gesCloudUrl,
	onClose,
	onDeleted,
}: DeleteOrganizationModalProps) => {
	const [isLoading, setIsLoading] = useState(false);
	const [errorCode, setErrorCode] = useState<GesErrorCode | null>(null);

	const handleConfirm = useCallback(async () => {
		if (isLoading) return;
		setIsLoading(true);
		setErrorCode(null);

		let next: DeleteOrganizationResponse;
		try {
			next = await gesCloudApi.deleteOrganization();
		} catch (error) {
			setErrorCode(toGesErrorCode(error));
			setIsLoading(false);
			return;
		}

		try {
			await onDeleted(next);
		} finally {
			setIsLoading(false);
		}
	}, [gesCloudApi, isLoading, onDeleted]);

	const errorTitle = errorCode
		? isDeleteOrganizationErrorCode(errorCode)
			? t(`enterprise-cloud.org-settings.organization.delete.errors.${errorCode}.title`)
			: getGesErrorTitle(errorCode)
		: null;

	const errorDescription = errorCode
		? isDeleteOrganizationErrorCode(errorCode)
			? t(`enterprise-cloud.org-settings.organization.delete.errors.${errorCode}.description`)
			: getGesErrorDescription(errorCode, gesCloudUrl)
		: null;

	return (
		<AlertDialog onOpenChange={(value) => !value && !isLoading && onClose()} open>
			<AlertDialogContent focus="low" status="error">
				<AlertDialogHeader>
					<AlertDialogIcon icon="alert-circle" />
					<AlertDialogTitle>
						{t("enterprise-cloud.org-settings.organization.delete.modal.title").replace(
							"{{name}}",
							organizationName,
						)}
					</AlertDialogTitle>
					<AlertDialogDescription>
						{t("enterprise-cloud.org-settings.organization.delete.modal.description")}
					</AlertDialogDescription>
					{errorCode && (
						<Alert className="lg:col-start-2" focus="high" role="alert" status="error">
							<AlertIcon icon="circle-alert" />
							<AlertTitle>{errorTitle}</AlertTitle>
							<AlertDescription>{errorDescription}</AlertDescription>
						</Alert>
					)}
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel disabled={isLoading} onClick={onClose}>
						{t("cancel")}
					</AlertDialogCancel>
					<AlertDialogAction
						disabled={isLoading}
						onClick={(event) => {
							event.preventDefault();
							void handleConfirm();
						}}
					>
						{isLoading && <Icon className="mr-2 h-4 w-4 animate-spin" icon="loader-circle" />}
						{t("enterprise-cloud.org-settings.organization.delete.modal.confirm")}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
};
