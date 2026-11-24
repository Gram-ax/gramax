import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";

type Failure = { props?: DefaultError["props"]; cause?: unknown };

/** The git call was stopped through its cancel token: the code sits on the error or on what it wraps. */
const isCancelledOperation = (error: Failure): boolean =>
	error.props?.errorCode === GitErrorCode.CancelledOperation ||
	(error.cause as Failure)?.props?.errorCode === GitErrorCode.CancelledOperation;

export default isCancelledOperation;
