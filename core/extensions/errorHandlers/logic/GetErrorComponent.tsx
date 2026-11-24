import getEnterpriseErrors from "@ext/enterprise/errors/getEnterpriseErrors";
import NetworkApiErrorComponent from "@ext/errorHandlers/network/components/NetworkApiError";
import { NetworkApiErrorCode } from "@ext/errorHandlers/network/NetworkApiError";
import getMergeRequestErrors from "@ext/git/core/GitMergeRequest/errors/getMergeRequestErrors";
import PdfSaveFailedError, { PDF_SAVE_FAILED } from "@ext/print/errors/PdfSaveFailed";
import getStorageErrors from "@ext/storage/components/getStorageErrors";
import getWorkspaceErrors from "@ext/workspace/error/getWorkspaceErrors";
import type { ReactNode } from "react";
import getFileStructueErrors from "../../../logic/FileStructue/error/logic/getFileStructueErrors";
import getGitErrors from "../../git/error/getGitError";
import CommandFailedError from "../client/components/CommandFailedError";
import { ErrorDialog } from "../client/components/ErrorDialog";
import ErrorCode from "../model/ErrorCode";
import type DefaultError from "./DefaultError";

export interface GetErrorComponentProps {
	error: DefaultError;
	onCancelClick: () => void;
}

const getComponents = (): {
	[key: string]: (args: GetErrorComponentProps) => ReactNode;
} => ({
	...getFileStructueErrors(),
	...getGitErrors(),
	...getStorageErrors(),
	...getMergeRequestErrors(),
	...getEnterpriseErrors(),
	...getWorkspaceErrors(),
	[NetworkApiErrorCode]: NetworkApiErrorComponent,
	[ErrorCode.CommandFailed]: CommandFailedError,
	[PDF_SAVE_FAILED]: PdfSaveFailedError,
});

/** `DialogContent` comes from `ErrorDialog`: only it knows whether an action in flight should block closing. */
const GetErrorComponent = (args: GetErrorComponentProps): ReactNode => {
	if (!args.error) return;
	const Component = getComponents()[args.error.props?.errorCode];
	if (Component) return Component(args);
	return <ErrorDialog error={args.error} onCancelClick={args.onCancelClick} />;
};

export default GetErrorComponent;
