import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { ErrorDescription } from "@ext/errorHandlers/model/ErrorDescription";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type GitErrorProps from "@ext/git/core/GitCommands/errors/model/GitErrorProps";
import gitErrorLocalization from "@ext/git/error/gitErrorLocalization";
import t from "@ext/localization/locale/translate";

/** Codes the reader resolves, not our faults; anything unlisted stays a `failure`. */
const userActionCodes = new Set<GitErrorCode>([
	GitErrorCode.AlreadyExistsError,
	GitErrorCode.BranchCheckedOutElsewhere,
	GitErrorCode.CheckoutConflictError,
	GitErrorCode.ContentTooLargeError,
	GitErrorCode.DeleteCurrentBranch,
	GitErrorCode.GitPushError,
	GitErrorCode.InvalidPathError,
	GitErrorCode.MergeConflictError,
	GitErrorCode.NetworkConntectionError,
	GitErrorCode.NetworkTimeoutError,
	GitErrorCode.NotAuthorizedError,
	GitErrorCode.NotEnoughDiskSpace,
	GitErrorCode.PushDeclinedByRemoteError,
	GitErrorCode.PushRejectedError,
	GitErrorCode.RemoteRepositoryNotFoundError,
	GitErrorCode.GitServerMaintenanceError,
	GitErrorCode.WorkingDirNotEmpty,
]);

const noticeCodes = new Set<GitErrorCode>([GitErrorCode.CancelledOperation]);

const kindOf = (errorCode: GitErrorCode): ErrorDescription["kind"] => {
	if (userActionCodes.has(errorCode)) return "user-action";
	if (noticeCodes.has(errorCode)) return "notice";
	return "failure";
};

/** Accepts a `GitError` in-process or its plain-object form after crossing the api. */
export const describeGitError = (error: {
	props?: DefaultError["props"];
	cause?: { message?: string };
	title?: string;
}): ErrorDescription => {
	const props: DefaultError["props"] = error?.props ?? {};
	const localize = gitErrorLocalization[props.errorCode];

	if (!localize) return { message: t("app.error.command-failed.body"), showCause: true };

	const described = localize({
		caller: props.caller,
		error: { data: props.errorData, message: error?.cause?.message ?? "", props: props as GitErrorProps },
	});

	return {
		message: described.message,
		template: described.template,
		title: error?.title ?? described.title,
		// A `GitError` always carries a cause: the libgit2 failure or the raise site.
		showCause: true,
		kind: kindOf(props.errorCode as GitErrorCode),
	};
};

export default describeGitError;
