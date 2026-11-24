import type ErrorType from "../model/ErrorTypes";
import type DefaultError from "./DefaultError";

/** What a `DefaultError` turns into on its way to the client: the body of a failed command. */
export interface SerializedError {
	isWarning: boolean;
	message: string;
	stack?: string;
	cause: { name: string; message: string; stack?: string } | null;
	props: DefaultError["props"];
	title?: string;
	icon?: string;
	type: ErrorType;
}

/** A hidden cause (`HIDE_ERROR_CAUSE`) is never shown by the client, so its stacks are not sent either. */
const serializeError = (error: DefaultError): SerializedError => {
	const showCause = !error.props?.causeHidden && error.props?.showCause !== false;
	return {
		isWarning: error.isWarning,
		message: error.message,
		stack: showCause ? error.stack : undefined,
		cause: error.cause
			? {
					name: error.cause.name,
					stack: showCause ? error.cause.stack : undefined,
					message: error.cause.message,
				}
			: null,
		props: error.props,
		title: error.title,
		icon: error.icon,
		type: error.type,
	};
};

export default serializeError;
