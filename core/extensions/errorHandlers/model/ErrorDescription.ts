import type { MessageTemplate } from "@ext/errorHandlers/model/MessageTemplate";

/** Built on the frontend: a sentence built at the throw site would take the server's language. */
export interface ErrorDescription {
	/** For logs and non-React callers; the dialog renders `template` when present. */
	message?: string;
	template?: MessageTemplate;
	title?: string;
	showCause?: boolean;
	/** An explicit `kind` from the caller wins over this. */
	kind?: "user-action" | "notice" | "failure";
}

export default ErrorDescription;
