import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { ErrorDialog, Paragraphs } from "@ext/errorHandlers/client/components/ErrorDialog";
import t from "@ext/localization/locale/translate";
import { tCode } from "@ext/localization/locale/translateTemplate";
import type { AppSettingsEditorProps } from "@ext/settings/components/AppSettingsEditor";
import { Level } from "@ext/settings/logic/settings";
import type { GetErrorComponentProps } from "../../errorHandlers/logic/GetErrorComponent";

const CatalogExistsError = ({ error, onCancelClick }: GetErrorComponentProps) => {
	const formatError = () => {
		// Unreachable in practice; kept so a malformed error still renders something.
		if (!error.props?.storage) return error.message;
		return tCode("catalog.error.already-exist-2", {
			storage: error.props.storage,
			name: error.props.name,
		});
	};

	const onConfigure = () => {
		ModalToOpenService.setValue<AppSettingsEditorProps>(ModalToOpen.AppSettings, {
			defaultLevel: Level.catalog,
			onClose: () => ModalToOpenService.resetValue(),
			onCatalogSubmit: onCancelClick,
		});
	};

	return (
		<ErrorDialog
			error={error}
			kind="user-action"
			onCancelClick={onCancelClick}
			primaryButton={{ text: t("catalog.configure"), onClick: onConfigure }}
			secondaryButton={{ text: t("close"), onClick: onCancelClick }}
			title={t("catalog.error.already-exist")}
		>
			<Paragraphs nodes={formatError()} />
		</ErrorDialog>
	);
};

export default CatalogExistsError;
