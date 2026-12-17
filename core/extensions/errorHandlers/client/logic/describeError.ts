import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import type { ErrorDescription } from "@ext/errorHandlers/model/ErrorDescription";
import ErrorType from "@ext/errorHandlers/model/ErrorTypes";
import type { MessageTemplate } from "@ext/errorHandlers/model/MessageTemplate";
import describeGitError from "@ext/git/error/describeGitError";
import t from "@ext/localization/locale/translate";

/** The error may be a plain object once it has crossed the api, so call no methods on it. */
export const describeError = (error: DefaultError): ErrorDescription => {
	if (!error) return {};
	if (error.type === ErrorType.Git) return describeGitError(error);

	if (error.props?.errorCode === ErrorCode.CommandFailed)
		return {
			message: t("app.error.command-failed.body"),
			title: error.title ?? t("app.error.command-failed.title"),
			showCause: true,
		};

	return {
		message: error.message,
		template: error.props?.messageTemplate as MessageTemplate | undefined,
		title: describeTitle(error),
		// A handled error's sentence is the whole story; a wrapped failure (`cause`) or an error that is not
		// a `DefaultError` at all (no `props`) keeps the details. `hideErrorCause` still wins.
		showCause: error.props?.showCause ?? (!error.props || Boolean(error.cause)),
		kind: error.isWarning ? "user-action" : undefined,
	};
};

/** A title needs no element substitution, so its template is translated here. */
const describeTitle = (error: DefaultError): string | undefined => {
	const template = error.props?.titleTemplate as MessageTemplate | undefined;
	if (!template) return error.title;
	return t(template.key, template.values as Record<string, string>);
};

export default describeError;
