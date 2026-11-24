import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import type GetErrorComponent from "@ext/errorHandlers/logic/GetErrorComponent";
import t from "@ext/localization/locale/translate";
import type { ComponentProps } from "react";

const LogoutFailed = ({ error, onCancelClick }: ComponentProps<typeof GetErrorComponent>) => (
	<ErrorDialog error={error} kind="user-action" onCancelClick={onCancelClick} title={t("enterprise.logout.error")} />
);

export default LogoutFailed;
