import type { CredsArgs } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";

/**
 * Failed-call args land in `cause.stack`, which users paste into public issues.
 * `username` and `protocol` stay: they show how authentication was attempted.
 */
export const redactCreds = (args: unknown): void => {
	const creds = (args as CredsArgs)?.creds;
	if (!creds) return;

	if (creds.accessToken) creds.accessToken = "<redacted>";
	if (creds.authorName) creds.authorName = "<redacted>";
	if (creds.authorEmail) creds.authorEmail = "<redacted>";
};

export default redactCreds;
