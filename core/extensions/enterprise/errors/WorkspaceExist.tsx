import Workspace from "@core-ui/ContextServices/Workspace";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import type GetErrorComponent from "@ext/errorHandlers/logic/GetErrorComponent";
import t from "@ext/localization/locale/translate";
import type { ComponentProps } from "react";

const WorkspaceExist = ({ onCancelClick, error }: ComponentProps<typeof GetErrorComponent>) => {
	const workspacePath = error.props?.workspacePath;
	const apiUrlCreator = useApiUrlCreator();

	return (
		<ErrorDialog
			error={error}
			kind="user-action"
			onCancelClick={onCancelClick}
			primaryButton={{
				text: t("enterprise.workspace-exists-action"),
				onClick: () => {
					Workspace.setActive(workspacePath, apiUrlCreator);
					onCancelClick();
				},
			}}
			title={error.title ?? t("enterprise.workspace-exists-title")}
		/>
	);
};

export default WorkspaceExist;
