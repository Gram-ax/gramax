import type { ComponentProps } from "react";
import { ErrorDialog } from "../../errorHandlers/client/components/ErrorDialog";
import type GetErrorComponent from "../../errorHandlers/logic/GetErrorComponent";
import NotFoundedBranchError from "../actions/Clone/error/components/NotFoundedBranchError";
import type GitError from "../core/GitCommands/errors/GitError";
import { isRemoteNotDetermined } from "./gitErrorLocalization";
import RemoteNotDeterminedError from "./RemoteNotDeterminedError";

const NotFoundErrorHandler = ({ error, onCancelClick }: ComponentProps<typeof GetErrorComponent>) => {
	const e = error as GitError;
	const caller = e.props.caller;

	// Matched on the libgit2 line, not the caller: push and fetch both raise it.
	if (isRemoteNotDetermined((e.cause as Error)?.message))
		return <RemoteNotDeterminedError error={error} onCancelClick={onCancelClick} />;

	if (caller === "clone") {
		const notFoundedBranch = e.props.errorData?.what;
		return notFoundedBranch ? (
			<NotFoundedBranchError notFoundedBranch={notFoundedBranch} onCancelClick={onCancelClick} />
		) : (
			<ErrorDialog error={error} onCancelClick={onCancelClick} />
		);
	}

	return <ErrorDialog error={error} onCancelClick={onCancelClick} />;
};

export default NotFoundErrorHandler;
