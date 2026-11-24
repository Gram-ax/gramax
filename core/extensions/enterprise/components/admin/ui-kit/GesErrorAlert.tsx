import { FloatingAlert } from "@ext/enterprise/components/admin/ui-kit/FloatingAlert";
import type { GesErrorCode } from "@ext/enterprise/errors/GesError";
import { getGesErrorTitle, getSaveErrorText } from "@ext/enterprise/errors/getGesErrorText";

interface GesErrorAlertProps {
	code: GesErrorCode | null;
	/** The server the page talks to, named in the error text. */
	serverUrl: string;
}

/** A failed action on a page that stays usable: the cause floats over it. */
export function GesErrorAlert({ code, serverUrl }: GesErrorAlertProps) {
	return (
		<FloatingAlert
			message={code && getSaveErrorText(code, serverUrl)}
			show={Boolean(code)}
			title={code ? getGesErrorTitle(code) : undefined}
		/>
	);
}
