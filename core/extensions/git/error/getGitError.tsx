import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import PushDeclinedByRemoteErrorComponent from "@ext/git/actions/Publish/error/components/PushDeclinedByRemoteError";
import { RepositoryHealthcheckError } from "@ext/git/actions/RepositoryBroken/RepositoryHealthcheckFailed";
import type { ComponentProps, ReactNode } from "react";
import type GetErrorComponent from "../../errorHandlers/logic/GetErrorComponent";
import CheckoutConflictErrorComponent from "../actions/Branch/error/components/CheckoutConflictError";
import GitErrorCode from "../core/GitCommands/errors/model/GitErrorCode";
import NotFoundErrorHandler from "./NotFoundErrorHandler";

const getGitErrors = (): {
	[key: string]: (args: ComponentProps<typeof GetErrorComponent>) => ReactNode;
} => ({
	[GitErrorCode.NotFoundError]: NotFoundErrorHandler,
	[GitErrorCode.CheckoutConflictError]: CheckoutConflictErrorComponent,
	[GitErrorCode.HealthcheckFailed]: RepositoryHealthcheckError,
	// A branch that is only busy for a moment needs no recovery, just the error.
	[GitErrorCode.CurrentBranchNotFoundError]: (args) =>
		args.error.props?.repositoryBroken ? (
			<RepositoryHealthcheckError {...args} />
		) : (
			<ErrorDialog error={args.error} onCancelClick={args.onCancelClick} />
		),
	[GitErrorCode.PushDeclinedByRemoteError]: PushDeclinedByRemoteErrorComponent,
});

export default getGitErrors;
