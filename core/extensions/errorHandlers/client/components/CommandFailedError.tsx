import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import type GetErrorComponent from "@ext/errorHandlers/logic/GetErrorComponent";
import t from "@ext/localization/locale/translate";
import type { ComponentProps } from "react";

const CommandFailedError = ({ error, onCancelClick }: ComponentProps<typeof GetErrorComponent>) => {
	const onRefresh = () => {
		onCancelClick();
		window.location.reload();
	};

	return (
		<ErrorDialog
			error={error}
			onCancelClick={onCancelClick}
			primaryButton={{ text: t("refresh"), onClick: onRefresh }}
			secondaryButton={{ text: t("close"), onClick: onCancelClick }}
		/>
	);
};

export default CommandFailedError;
