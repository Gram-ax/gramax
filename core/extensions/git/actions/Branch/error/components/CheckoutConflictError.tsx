import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import t from "@ext/localization/locale/translate";
import type { GetErrorComponentProps } from "../../../../../errorHandlers/logic/GetErrorComponent";

const CheckoutConflictErrorComponent = ({ onCancelClick, error }: GetErrorComponentProps) => {
	return (
		<ErrorDialog
			error={error}
			kind="user-action"
			onCancelClick={onCancelClick}
			title={t("git.checkout.error.conflict")}
		>
			<p>{t("git.checkout.error.conflict-diagnosis")}</p>
			<p>{t("git.checkout.error.conflict-recipe")}</p>
		</ErrorDialog>
	);
};

export default CheckoutConflictErrorComponent;
