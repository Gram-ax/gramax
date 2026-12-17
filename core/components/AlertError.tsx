import ErrorDetails, { hasStack } from "@ext/errorHandlers/client/components/ErrorDetails";
import t from "@ext/localization/locale/translate";
import { InlineError } from "@ui-kit/InlineError";
import type { ReactElement } from "react";

interface AlertErrorProps {
	title?: string;
	/** `message` is the text for the user; a `stack`, if any, goes under the technical details. */
	error: { message: string; stack?: string };
	/** The error itself, shown only under the technical details — its message is developer text. */
	cause?: Error;
}

const AlertError = ({ title, error, cause }: AlertErrorProps): ReactElement => (
	<InlineError
		className="my-2"
		// `col-start-2`: under the message, not the icon; `my-0`: the alert's grid gap spaces the rows.
		details={
			<ErrorDetails
				cause={cause ?? (hasStack(error as Error) ? (error as Error) : undefined)}
				className="col-start-2 my-0"
			/>
		}
		title={title ?? t("app.error.something-went-wrong")}
	>
		<span className="whitespace-pre-line">{error.message}</span>
	</InlineError>
);

export default AlertError;
