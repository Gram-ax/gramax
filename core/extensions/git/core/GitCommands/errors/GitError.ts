/** biome-ignore-all lint/suspicious/noExplicitAny: legacy Git error payloads are intentionally untyped */
import type GitErrorProps from "@ext/git/core/GitCommands/errors/model/GitErrorProps";
import DefaultError from "../../../../errorHandlers/logic/DefaultError";
import ErrorType from "../../../../errorHandlers/model/ErrorTypes";
import type { Caller } from "./model/Caller";
import type GitErrorCode from "./model/GitErrorCode";
import type GitErrorContextProps from "./model/GitErrorContextProps";

/** A `LibGit2Error` in-process, plain json after crossing the api, or nothing when we raise it ourselves. */
type WrappedFailure = {
	name?: string;
	message?: string;
	stack?: string;
	data?: Record<string, string>;
};

/**
 * Not localized: in `docportal` it is raised on the server, so `describeGitError` words it
 * on the frontend. `message` is an English technical record for logs and `sendBug`.
 */
export default class GitError extends DefaultError {
	declare protected _props: GitErrorProps;

	constructor(
		errorCode: GitErrorCode,
		defaultError: WrappedFailure,
		props: Partial<GitErrorContextProps> & Record<string, unknown>,
		caller?: Caller,
		isWarninig?: boolean,
		title?: string,
	) {
		super(
			GitError._technicalMessage(errorCode, caller, defaultError),
			GitError._buildCause(defaultError, errorCode, { ...props, caller }),
			{ ...props, caller, errorCode, errorData: defaultError?.data },
			isWarninig,
			title,
		);
	}

	private static _technicalMessage(errorCode: GitErrorCode, caller: Caller, defaultError: WrappedFailure): string {
		const where = caller ? `${errorCode} (${caller})` : errorCode;
		return defaultError?.message ? `${where}: ${defaultError.message}` : where;
	}

	/**
	 * With no underlying failure, the cause is the raise-site stack plus the git context; it is
	 * captured here because `this.stack` does not exist until `super` has run.
	 */
	private static _buildCause(
		defaultError: WrappedFailure,
		errorCode: GitErrorCode,
		context: Record<string, unknown>,
	): Error {
		if (defaultError)
			return {
				stack: GitError._getCause(defaultError),
				name: defaultError.name ?? errorCode,
				message: defaultError.message,
			} as Error;

		return {
			stack: `${GitError._raiseSite()}\n\nContext: ${JSON.stringify(context, null, 2)}`,
			// `ErrorDetails` renders `Fn:` from name and `Message:` from message; no caller drops `Fn:`.
			name: context.caller as string,
			message: errorCode,
		} as Error;
	}

	/** Drops only the `Error` header line; frames are kept unfiltered. */
	private static _raiseSite(): string {
		return new Error().stack?.split("\n").slice(1).join("\n") || "<no stacktrace>";
	}

	get props(): GitErrorProps {
		return this._props;
	}

	override get type() {
		return ErrorType.Git;
	}

	/** No `Fn:`/`Message:` header: `ErrorDetails` writes it, so raw `LibGit2Error`s read the same. */
	private static _getCause(defaultError: WrappedFailure) {
		return defaultError?.stack || "<no stacktrace>";
	}
}
