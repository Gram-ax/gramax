import ErrorDetails from "@ext/errorHandlers/client/components/ErrorDetails";
import t from "@ext/localization/locale/translate";
import { InlineError } from "@ui-kit/InlineError";
import type { ReactElement } from "react";

interface AlertErrorProps {
	title?: string;
	error: { message: string; stack?: string };
}

const AlertError = ({ title, error }: AlertErrorProps): ReactElement => (
	<InlineError
		className="my-2"
		// `col-start-2`: under the message, not the icon; `my-0`: the alert's grid gap spaces the rows.
		details={<ErrorDetails cause={error as Error} className="col-start-2 my-0" />}
		title={title ?? t("app.error.something-went-wrong")}
	>
		<span className="whitespace-pre-line">{error.message}</span>
	</InlineError>
);

export default AlertError;
