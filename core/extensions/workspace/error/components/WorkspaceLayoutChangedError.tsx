import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import type { GetErrorComponentProps } from "@ext/errorHandlers/logic/GetErrorComponent";
import t from "@ext/localization/locale/translate";

const WorkspaceLayoutChangedError = ({ error, onCancelClick }: GetErrorComponentProps) => (
	<ErrorDialog
		error={error}
		kind="user-action"
		onCancelClick={onCancelClick}
		primaryButton={{
			text: t("workspace-layout-changed.refresh"),
			onClick: () => {
				onCancelClick();
				window.location.reload();
			},
		}}
		secondaryButton={{ text: t("workspace-layout-changed.stay"), onClick: onCancelClick }}
		title={error.title}
	/>
);

export default WorkspaceLayoutChangedError;
