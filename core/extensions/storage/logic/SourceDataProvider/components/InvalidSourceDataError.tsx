import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import { useIsEnterprise } from "@ext/enterprise/utils/useIsEnterprise";
import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import type GetErrorComponent from "@ext/errorHandlers/logic/GetErrorComponent";
import t from "@ext/localization/locale/translate";
import useSourceData from "@ext/storage/components/useSourceData";
import { useOpenRestoreSourceTokenModal } from "@ext/storage/logic/SourceDataProvider/components/useOpenRestoreSourceTokenModal";
import getStorageNameByData from "@ext/storage/logic/utils/getStorageNameByData";
import { type ComponentProps, useEffect } from "react";

export interface InvalidSourceDataDialogProps {
	canConnect: boolean;
	onConnect: () => void;
	onCancel: () => void;
}

/** Renders without the source-data services. */
export const InvalidSourceDataDialog = ({ canConnect, onCancel, onConnect }: InvalidSourceDataDialogProps) => (
	<ErrorDialog
		icon="key-round"
		kind="user-action"
		onCancelClick={onCancel}
		primaryButton={
			canConnect ? { text: t("connect-storage"), onClick: onConnect } : { text: t("close"), onClick: onCancel }
		}
		secondaryButton={canConnect ? { text: t("close"), onClick: onCancel } : undefined}
		title={t("storage-not-connected")}
	>
		<p>{t("git.source.error.invalid-credentials.desc")}</p>
	</ErrorDialog>
);

/** Enterprise cannot reconnect a storage from here: the administrator owns it. */
export const EnterpriseInvalidSourceDataDialog = ({ onCancel }: { onCancel: () => void }) => (
	<ErrorDialog kind="user-action" onCancelClick={onCancel} title={t("storage-not-connected")}>
		<p>{t("git.source.error.invalid-credentials.enterprise-desc")}</p>
	</ErrorDialog>
);

const InvalidSourceDataError = ({ error, onCancelClick }: ComponentProps<typeof GetErrorComponent>) => {
	const isEnterprise = useIsEnterprise();
	if (isEnterprise) return <EnterpriseInvalidSourceDataDialog onCancel={onCancelClick} />;

	const sourceDatas = SourceDataService.value;

	useEffect(() => {
		const sourceIndex = sourceDatas.findIndex((s) => getStorageNameByData(s) === error.props?.sourceName);
		if (sourceIndex === -1) return;
		sourceDatas[sourceIndex].isInvalid = true;
		SourceDataService.value = [...sourceDatas];
	}, [error.props?.sourceName]);

	const source = useSourceData(error.props?.sourceName as string);
	const openRestoreSourceModal = useOpenRestoreSourceTokenModal(source);

	const onConnect = () => {
		onCancelClick?.();
		openRestoreSourceModal();
	};

	return <InvalidSourceDataDialog canConnect={Boolean(source)} onCancel={onCancelClick} onConnect={onConnect} />;
};

export default InvalidSourceDataError;
