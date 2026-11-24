import { ErrorDialog, Paragraphs } from "@ext/errorHandlers/client/components/ErrorDialog";
import type GetErrorComponent from "@ext/errorHandlers/logic/GetErrorComponent";
import type NetworkApiError from "@ext/errorHandlers/network/NetworkApiError";
import t from "@ext/localization/locale/translate";
import type { ComponentProps } from "react";

/** The request, the stack of the call that made it, then the server's body. */
const describeResponse = (error: NetworkApiError) => {
	const { errorJson, status, url } = error.props;
	const response = typeof errorJson === "string" ? errorJson : JSON.stringify(errorJson, null, 2);
	return [`Request: ${url}`, `Status: ${status}`, "", error.stack, "", `Response: ${response}`].join("\n");
};

/** Advice by status; `null` keeps the generic advice, the only case where a reload is offered. */
const describeStatus = (status: number): string | null => {
	if (status === 401) return t("app.error.network-api.unauthorized");
	// Also GitHub's spent rate limit, indistinguishable here from a missing permission.
	if (status === 403) return t("app.error.network-api.forbidden");
	if (status === 404) return t("app.error.network-api.not-found");
	if (status >= 500) return t("app.error.network-api.server");
	return null;
};

const NetworkApiErrorComponent = ({ error: defaultError, onCancelClick }: ComponentProps<typeof GetErrorComponent>) => {
	const error = defaultError as NetworkApiError;
	const body = describeStatus(error.props?.status);

	const onRefresh = () => {
		onCancelClick();
		window.location.reload();
	};

	const buttons = body
		? {}
		: {
				primaryButton: { text: t("refresh"), onClick: onRefresh },
				secondaryButton: { text: t("close"), onClick: onCancelClick },
			};

	return (
		<ErrorDialog
			details={{ content: describeResponse(error) }}
			error={error}
			onCancelClick={onCancelClick}
			title={error.title || t("app.error.something-went-wrong")}
			{...buttons}
		>
			<Paragraphs nodes={body ?? t("app.error.command-failed.body")} />
		</ErrorDialog>
	);
};

export default NetworkApiErrorComponent;
