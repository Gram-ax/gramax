import GitError from "@ext/git/core/GitCommands/errors/GitError";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import type { Caller } from "@ext/git/core/GitCommands/errors/model/Caller";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import describeGitError from "@ext/git/error/describeGitError";
import t from "@ext/localization/locale/translate";

// rustcall appends the command's arguments (repo path, creds); they must never reach the dialog body.
const ARGS = {
	repoPath: "/Users/user/Documents/gramax/devops-workspace",
	creds: { authorName: "Ada Lovelace", accessToken: "glpat-secret", username: "git" },
};

const libGit2Cause = (name: string, message: string, klass: number, code: number) =>
	new LibGit2Error(name, `${message}\nArgs:${JSON.stringify(ARGS)}`, 1, klass, code);

/** The plain-JSON shape `apiUtils.sendError` delivers to the dialog. */
const overTheWire = (error: GitError) =>
	JSON.parse(
		JSON.stringify({
			message: error.message,
			cause: { name: error.cause?.name, message: error.cause?.message, stack: error.cause?.stack },
			props: error.props,
			title: error.title,
			type: error.type,
		}),
	);

describe("describeGitError — a missing remote", () => {
	const error = new GitError(
		GitErrorCode.NotFoundError,
		libGit2Cause(
			"git (push, 1, 4, 1)",
			"could not determine remote for 'refs/remotes/origin/test'; class=Reference (4)",
			4,
			1,
		),
		{ repositoryPath: "/devops-workspace" },
		"push",
	);

	test("names the branch and nothing else", () => {
		expect(describeGitError(error).template).toEqual({
			key: "git.error.not-found.remote.message",
			values: { branch: "test" },
		});
		expect(describeGitError(error).title).toBe(t("git.error.not-found.remote.title"));
	});

	test("reads the same off the plain object the api delivers", () => {
		expect(describeGitError(overTheWire(error))).toEqual(describeGitError(error));
	});

	test("a branch name with slashes stays whole", () => {
		const slashed = new GitError(
			GitErrorCode.NotFoundError,
			libGit2Cause("git (fetch, 1, 4, 1)", "could not determine remote for 'refs/remotes/upstream/feat/x'", 4, 1),
			{ repositoryPath: "/devops-workspace" },
			"fetch",
		);

		expect(describeGitError(slashed).template?.values).toEqual({ branch: "feat/x" });
	});

	test("a remote that is not origin is recognised all the same", () => {
		const upstream = new GitError(
			GitErrorCode.NotFoundError,
			libGit2Cause("git (fetch, 1, 4, 1)", "could not determine remote for 'refs/remotes/upstream/main'", 4, 1),
			{ repositoryPath: "/devops-workspace" },
			"fetch",
		);

		expect(describeGitError(upstream).template?.key).toBe("git.error.not-found.remote.message");
		expect(describeGitError(upstream).title).toBe(t("git.error.not-found.remote.title"));
	});
});

describe("describeGitError — nothing to say", () => {
	const dumpsArgs = (text?: string) => !!text && (text.includes("Args:") || text.includes("accessToken"));

	test("a caller with no message of its own gets the generic sentence, not the libgit2 dump", () => {
		const error = new GitError(
			GitErrorCode.NotFoundError,
			libGit2Cause("git (git_commit_create, 1, 4, 3)", "object not found - no match for id (7c1f0a2e)", 4, 3),
			{ repositoryPath: "/gramax-docs" },
			"commit",
		);

		const described = describeGitError(error);
		expect(described.message).toBe(t("git.error.not-found.generic"));
		expect(dumpsArgs(described.message)).toBe(false);
		// The cause is still there, so the details block has everything support asks for.
		expect(described.showCause).toBe(true);
	});

	test("pull without a named ref no longer falls out of the switch with nothing", () => {
		const error = new GitError(
			GitErrorCode.NotFoundError,
			libGit2Cause("git (pull, 1, 4, 3)", "reference not found", 4, 3),
			{ repositoryPath: "/gramax-docs" },
			"pull",
		);

		expect(describeGitError(error).message).toBe(t("git.error.not-found.generic"));
	});

	test("a fetch of a branch the storage no longer has names the branch, not the ref or the arguments", () => {
		const error = new GitError(
			GitErrorCode.NotFoundError,
			libGit2Cause("git (fetch, 1, 4, 3)", "reference 'refs/heads/gone' not found", 4, 3),
			{ repositoryPath: "/gramax-docs" },
			"fetch",
		);

		const described = describeGitError(error);
		expect(described.template).toEqual({ key: "git.error.not-found.remote-branch", values: { what: "gone" } });
		expect(described.title).toBe(t("git.error.title.branch-not-found"));
		expect(described.message).not.toMatch(/refs\/heads|Args/);
	});

	test("a fetch that names no ref gets the generic sentence", () => {
		const error = new GitError(
			GitErrorCode.NotFoundError,
			libGit2Cause("git (fetch, 1, 4, 3)", "object not found", 4, 3),
			{ repositoryPath: "/gramax-docs" },
			"fetch",
		);

		expect(describeGitError(error).message).toBe(t("git.error.not-found.generic"));
	});

	test("a push rejected for an unrecognised reason keeps the arguments out too", () => {
		const cause = new Error(`cannot push to a non-bare repository\nArgs:${JSON.stringify(ARGS)}`);
		const error = new GitError(GitErrorCode.PushRejectedError, cause, { repositoryPath: "/x" }, "push");

		const described = describeGitError(error);
		expect(described.message).toBe(t("git.publish.error.unknown"));
		expect(dumpsArgs(described.message)).toBe(false);
	});

	test("an unregistered code says so rather than printing libgit2", () => {
		const error = new GitError(
			"SomethingWeNeverMapped" as GitErrorCode,
			libGit2Cause("git (push, 1, 99, 99)", "who knows", 99, 99),
			{ repositoryPath: "/x" },
			"push",
		);

		expect(describeGitError(error).message).toBe(t("app.error.command-failed.body"));
		expect(describeGitError(error).showCause).toBe(true);
	});

	test("AlreadyExistsError from a caller other than branch or clone does not blow up", () => {
		const error = new GitError(
			GitErrorCode.AlreadyExistsError,
			libGit2Cause("git (push, 1, 4, 4)", "reference already exists", 4, 4),
			{ repositoryPath: "/x" },
			"push",
		);

		expect(() => describeGitError(error)).not.toThrow();
		expect(describeGitError(error).message).toBe(t("git.error.already-exists"));
	});
});

describe("describeGitError — a clone that did not finish", () => {
	const cloneFailure = (errorCode: GitErrorCode, message: string, klass: number, code: number) =>
		new GitError(
			errorCode,
			libGit2Cause(`git (git_clone, 1, ${klass}, ${code})`, message, klass, code),
			{
				repositoryPath: "/gramax-docs",
				remoteUrl: "https://gitlab.example.com/dr/gramax.git",
				branchName: "master",
			},
			"clone",
		);

	test.each([
		["too many redirects or authentication replays", 1],
		["unexpected http status code: 401", 401],
	])("an authentication failure during clone explains how to restore access: %s", (message, code) => {
		const cause = new LibGit2Error("git (clone, 1, 34, 1)", message, 1, 34, code, "clone");
		const error = new GitError(cause.code, cause, { repositoryPath: "/gramax-docs" }, "clone");
		const described = describeGitError(overTheWire(error));

		expect(described.title).toBe(t("git.clone.error.cannot-clone"));
		expect(described.message).toBe(t("git.clone.error.access-denied"));
		expect(described.message).not.toContain("unpublished");
		expect(described.message).not.toContain("неопубликован");
		// The sentence already says how to restore access, so the libgit2 line adds nothing for the reader.
		expect(described.showCause).toBe(false);
		expect(error.cause.message).toContain(message);
	});

	test("a 404 names the address, not the local folder", () => {
		const described = describeGitError(
			cloneFailure(GitErrorCode.RemoteRepositoryNotFoundError, "unexpected http status code: 404", 34, 404),
		);

		expect(described.template).toEqual({
			key: "git.error.not-found.repo.message",
			values: { url: "https://gitlab.example.com/dr/gramax.git" },
		});
		expect(described.title).toBe(t("git.error.not-found.repo.title"));
	});

	test("a 404 with no address left in the context still has a sentence", () => {
		const noUrl = new GitError(
			GitErrorCode.RemoteRepositoryNotFoundError,
			libGit2Cause("git (git_clone, 1, 34, 404)", "unexpected http status code: 404", 34, 404),
			{ repositoryPath: "/gramax-docs" },
			"clone",
		);

		expect(describeGitError(noUrl).template).toBeUndefined();
		expect(describeGitError(noUrl).message).toBe(t("git.error.not-found.repo.message-no-url"));
	});

	test("a sync of a catalog whose repository is gone keeps the local copy in the sentence", () => {
		const gone = new GitError(
			GitErrorCode.RemoteRepositoryNotFoundError,
			libGit2Cause("git (fetch, 1, 34, 16)", "server requires authentication that we do not support", 34, 16),
			{ repositoryPath: "/haleon", remoteUrl: "https://gitlab.example.com/demo/haleon.git" },
			"fetch",
		);
		const described = describeGitError(gone);

		expect(described.template).toEqual({
			key: "git.error.not-found.repo.sync-message",
			values: { url: "https://gitlab.example.com/demo/haleon.git" },
		});
		expect(described.title).toBe(t("git.error.not-found.repo.sync-title"));
		expect(described.kind).toBe("user-action");
	});

	test("a dropped connection is not the same sentence as a clone that failed unrecognisably", () => {
		const dropped = describeGitError(cloneFailure(GitErrorCode.CloneError, "early EOF", 6, -1));
		const unknown = describeGitError(cloneFailure(GitErrorCode.CloneError, "invalid pkt-len found", 6, -1));

		expect(dropped.message).toBe(t("git.clone.error.connection-lost"));
		expect(unknown.message).toBe(t("git.clone.error.generic"));
		expect(dropped.message).not.toBe(unknown.message);
	});

	test("neither of them prints the libgit2 line into the body", () => {
		for (const error of [
			cloneFailure(GitErrorCode.RemoteRepositoryNotFoundError, "unexpected http status code: 404", 34, 404),
			cloneFailure(GitErrorCode.CloneError, "early EOF", 6, -1),
		]) {
			const described = describeGitError(error);
			const rendered =
				described.message ?? t(described.template.key, described.template.values as Record<string, string>);
			expect(rendered).not.toContain("early EOF");
			expect(rendered).not.toContain("http status code");
			expect(rendered).not.toContain("Args:");
		}
	});
});

describe("describeGitError — technical details only where the sentence names nothing", () => {
	const raised = (
		errorCode: GitErrorCode,
		caller: Caller,
		failure: { message?: string; data?: Record<string, string> } = null,
	) => overTheWire(new GitError(errorCode, failure, { repositoryPath: "/gramax-docs" }, caller));

	test.each([
		["local changes before a merge", GitErrorCode.WorkingDirNotEmpty, "merge" as Caller, null],
		["a sync conflict", GitErrorCode.MergeConflictError, "pull" as Caller, null],
		[
			"no connection",
			GitErrorCode.NetworkConntectionError,
			"fetch" as Caller,
			{ message: "failed to resolve address" },
		],
		[
			"a publish behind the storage",
			GitErrorCode.PushRejectedError,
			"push" as Caller,
			{ data: { reason: "not-fast-forward" } },
		],
		[
			"no access to publish",
			GitErrorCode.NotAuthorizedError,
			"push" as Caller,
			{ message: "unexpected http status code: 403" },
		],
		[
			"a branch that is gone",
			GitErrorCode.NotFoundError,
			"checkout" as Caller,
			{ message: "reference 'refs/heads/zolotaya-karta' not found" },
		],
		[
			"a storage branch that is gone",
			GitErrorCode.NotFoundError,
			"fetch" as Caller,
			{ message: "reference 'refs/heads/zolotaya-karta' not found" },
		],
	])("%s is told in words, with no stack under them", (_, errorCode, caller, failure) => {
		const described = describeGitError(raised(errorCode, caller, failure));

		expect(described.showCause).toBe(false);
		// A decision for the reader: no red failure, no tracing hint.
		expect(described.kind).toBe("user-action");
	});

	test.each([
		[
			"a storage answer we do not recognise",
			GitErrorCode.HttpError,
			"push" as Caller,
			{ message: "unexpected http status code: 500" },
		],
		[
			"a publish rejected for no known reason",
			GitErrorCode.PushRejectedError,
			"push" as Caller,
			{ message: "pre-receive hook declined" },
		],
		[
			"no access outside sync and publish",
			GitErrorCode.NotAuthorizedError,
			"branch" as Caller,
			{ message: "status code: 401" },
		],
		[
			"a path Windows refuses, with no path in the failure",
			GitErrorCode.InvalidPathError,
			"checkout" as Caller,
			{ message: "invalid path" },
		],
		[
			"a checkout of a branch we could not name",
			GitErrorCode.NotFoundError,
			"checkout" as Caller,
			{ message: "object not found - no match for id (7c1f0a2e)" },
		],
		[
			"a branch lookup with no branch in its context",
			GitErrorCode.NotFoundError,
			"branch" as Caller,
			{ message: "object not found" },
		],
		[
			"a clone of a branch we could not name",
			GitErrorCode.NotFoundError,
			"clone" as Caller,
			{ message: "object not found" },
		],
		[
			"a lookup that names nothing we can show",
			GitErrorCode.NotFoundError,
			"commit" as Caller,
			{ message: "object not found - no match for id (7c1f0a2e)" },
		],
	])("%s keeps the details: they are the only clue", (_, errorCode, caller, failure) => {
		const described = describeGitError(raised(errorCode, caller, failure));

		expect(described.showCause).toBe(true);
		expect(described.kind).toBe("failure");
	});

	test("a raise site can still ask for the details on a code that hides them", () => {
		const error = new GitError(
			GitErrorCode.MergeConflictError,
			null,
			{ repositoryPath: "/r", showCause: true },
			"pull",
		);

		expect(describeGitError(overTheWire(error)).showCause).toBe(true);
	});
});

describe("GitError — raised as data, not as prose", () => {
	test("the message is the technical record and no locale string reaches it", () => {
		const error = new GitError(
			GitErrorCode.NotFoundError,
			libGit2Cause("git (push, 1, 4, 1)", "could not determine remote for 'refs/remotes/origin/test'", 4, 1),
			{ repositoryPath: "/devops-workspace" },
			"push",
		);

		expect(error.message).toContain(GitErrorCode.NotFoundError);
		expect(error.message).toContain("push");
		expect(error.message).not.toContain(t("git.error.not-found.remote.title"));
		expect(error.props.errorCode).toBe(GitErrorCode.NotFoundError);
		expect(error.props.caller).toBe("push");
	});

	test("an error we raised ourselves says where it was raised, not just what was looked for", () => {
		const error = new GitError(
			GitErrorCode.NotFoundError,
			null,
			{ repositoryPath: "/gramax-docs", what: "jul-2026" },
			"branch",
		);

		expect(error.cause).toBeTruthy();
		expect(error.cause.stack).toContain("gramax-docs");
		// A call site, not just the context.
		expect(error.cause.stack).toMatch(/\bat\b/);
		expect(describeGitError(error).template).toEqual({
			key: "git.error.not-found.branch",
			values: { what: "jul-2026" },
		});
	});

	test("the underlying failure reaches the cause whole — its name, its message, its stack", () => {
		const cause = libGit2Cause("git (branch_info, 1, 4, 3)", "cannot locate local branch 'jul-2026'", 4, 3);
		const error = new GitError(
			GitErrorCode.NotFoundError,
			cause,
			{ repositoryPath: "/gramax-docs", what: "jul-2026" },
			"branch",
		);

		expect(error.cause.name).toBe("git (branch_info, 1, 4, 3)");
		// The `Fn:`/`Message:` header is added by `ErrorDetails`, not baked into the stack.
		expect(error.cause.stack).toBe(cause.stack);
		// Args are kept: credentials are already redacted in `rustcall`.
		expect(error.cause.message).toContain("cannot locate local branch 'jul-2026'");
		expect(error.cause.message).toContain("Args:");
	});
});

describe("describeGitError — no merge base found", () => {
	test.each([
		["sync count (no caller)", undefined],
		["pull", "pull" as Caller],
	])("explains the history mismatch and recovery steps for %s without raw details", (_, caller) => {
		const error = new GitError(
			GitErrorCode.NoMergeBaseError,
			libGit2Cause("git (count_changed_files, 1, 22, 3)", "no merge base found", 22, 3),
			{ repositoryPath: "/mnt/rshb/debit-card-products" },
			caller,
		);

		const described = describeGitError(overTheWire(error));
		expect(described.title).toBe(t("git.error.no-merge-base.title"));
		expect(described.message).toBe(t("git.error.no-merge-base.message"));
		expect(described.kind).toBe("user-action");
		expect(described.showCause).toBe(false);
		expect(described.message).not.toContain("no merge base found");
		expect(described.message).not.toContain("Args:");
	});

	test("uses the branch-merge message when raised from a branch merge", () => {
		const error = new GitError(
			GitErrorCode.NoMergeBaseError,
			libGit2Cause("git (merge, 1, 22, 3)", "no merge base found", 22, 3),
			{ repositoryPath: "/mnt/rshb/debit-card-products" },
			"merge",
		);

		const described = describeGitError(overTheWire(error));
		expect(described.title).toBe(t("git.error.no-merge-base.merge-title"));
		expect(described.message).toBe(t("git.error.no-merge-base.merge-message"));
		expect(described.kind).toBe("user-action");
		expect(described.showCause).toBe(false);
	});
});
