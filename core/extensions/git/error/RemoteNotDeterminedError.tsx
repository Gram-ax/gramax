import Path from "@core/FileProvider/Path/Path";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import type { GetErrorComponentProps } from "@ext/errorHandlers/logic/GetErrorComponent";
import t from "@ext/localization/locale/translate";
import type InitStorageModal from "@ext/storage/components/InitStorageModal";
import type { ComponentProps } from "react";

/**
 * The remote has a URL but no fetch refspec; reconnecting the storage rewrites it.
 * `user-action`: the catalog was linked outside Gramax, so there is nothing to report.
 */
const RemoteNotDeterminedError = ({ error, onCancelClick }: GetErrorComponentProps) => {
	// `storage/init` relinks the open catalog, not the failed one; a catalog is named after its directory.
	const openCatalog = useCatalogPropsStore((state) => state.data?.name);
	const failedCatalog = new Path(error?.props?.repositoryPath ?? "").nameWithExtension;
	const canConnect = !!openCatalog && openCatalog === failedCatalog;

	const onConnect = () => {
		onCancelClick();
		ModalToOpenService.setValue<ComponentProps<typeof InitStorageModal>>(ModalToOpen.InitStorage, {
			onClose: () => ModalToOpenService.resetValue(),
		});
	};

	return (
		<ErrorDialog
			error={error}
			kind="user-action"
			onCancelClick={onCancelClick}
			primaryButton={canConnect ? { text: t("connect-storage"), onClick: onConnect } : undefined}
			secondaryButton={canConnect ? { text: t("close"), onClick: onCancelClick } : undefined}
			title={t("git.error.not-found.remote.title")}
		/>
	);
};

export default RemoteNotDeterminedError;
