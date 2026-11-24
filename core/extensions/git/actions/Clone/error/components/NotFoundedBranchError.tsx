import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import t from "@ext/localization/locale/translate";
import { tCode } from "@ext/localization/locale/translateTemplate";

// Exported for declaration emit of the story's `meta` (TS4023, fails only in CI).
export interface NotFoundedBranchErrorProps {
	version?: string;
	notFoundedBranch: string;
	onCancelClick: () => void;
}

const NotFoundedBranchError = ({ notFoundedBranch, onCancelClick }: NotFoundedBranchErrorProps) => {
	return (
		<ErrorDialog
			kind="user-action"
			onCancelClick={onCancelClick}
			title={tCode("clone-branch-not-found-title", { branch: notFoundedBranch })}
		>
			{t("clone-branch-not-found")}
		</ErrorDialog>
	);
};

export default NotFoundedBranchError;
