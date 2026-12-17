import type { ErrorDescription } from "@ext/errorHandlers/model/ErrorDescription";
import type { MessageTemplate } from "@ext/errorHandlers/model/MessageTemplate";
import type { Caller } from "@ext/git/core/GitCommands/errors/model/Caller";
import type GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type GitErrorProps from "@ext/git/core/GitCommands/errors/model/GitErrorProps";

export type GitErrorLocalization = {
	[key in GitErrorCode]: (props: {
		caller: Caller;
		error: {
			/** libgit2 failure data; keys differ per error code. */
			data: Record<string, string>;
			/** Raw libgit2 text. */
			message: string;
			props: GitErrorProps;
		};
	}) => {
		message: string;
		title?: string;
		/** Unrendered message, so the dialog can style substituted parts (branch as code, repository as link). */
		template?: MessageTemplate;
		/**
		 * Overrides the code's kind for this sentence: a `failure` arm that names what to do is a
		 * `user-action`, a `user-action` arm that names nothing is a `failure` (details are its only clue).
		 */
		kind?: ErrorDescription["kind"];
	};
};
