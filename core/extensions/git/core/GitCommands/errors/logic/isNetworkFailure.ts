import { getGitErrorCode } from "@ext/git/core/GitCommands/errors/logic/getGitErrorText";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";

/**
 * The git call never reached the server or lost it on the way: `LibGit2Error.fromRaw` decides it, from the synthetic
 * status 999 of the wasm transport on web and from libgit2's class, code and wording on desktop.
 */
const isNetworkFailure = (error: unknown): boolean => {
	const code = getGitErrorCode(error);
	return code === GitErrorCode.NetworkConntectionError || code === GitErrorCode.NetworkTimeoutError;
};

export default isNetworkFailure;
